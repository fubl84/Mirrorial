import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/hours_ahead.dart';
import 'calendar_service.dart';
import 'context_service.dart';
import 'weather_service.dart';

/// [isAsking] until the calendars and the weather have both answered. [dataFrom] is from when the values are, and counts when
/// they are old. It is null when there never were any.
typedef HoursAnswer = ({HoursAhead hours, bool isAsking, bool isOld, DateTime? dataFrom});

/// It listens to the calendars and the weather and does not watch them: they answer every few minutes, and a provider that watches
/// needs a picture of the mirror each time, also when nothing is different.
class HoursAheadNotifier extends AutoDisposeFamilyNotifier<HoursAnswer, String?> {
  Timer? _nextHour;

  @override
  HoursAnswer build(String? arg) {
    ref.listen(calendarEventsProvider, (_, __) => _look());
    ref.listen(weatherProvider(arg), (_, __) => _look());
    // The clock of a Raspberry Pi can jump after the start. This is looked at once a minute.
    ref.listen(contextSnapshotProvider, (_, __) => _look());
    ref.onDispose(() => _nextHour?.cancel());
    return _read();
  }

  void _look() {
    final next = _read();
    if (next != state) state = next;
  }

  HoursAnswer _read() {
    final now = ref.read(briefClockProvider)().toLocal();
    _nextHour?.cancel();
    _nextHour = Timer(hourOf(now).add(const Duration(hours: 1)).difference(now), _look);

    final calendars = ref.read(calendarEventsProvider).valueOrNull, answer = ref.read(weatherProvider(arg)).valueOrNull;
    final weather = answer?.value.weather;
    final hours = HoursAhead(now, weather: weather, events: calendars?.value ?? const []);
    final old = [calendars?.stale, if (hours.hasWeather) weather?.stale ?? answer?.stale].nonNulls.map((stale) => stale.dataFrom).toList();
    return (
      hours: hours,
      isAsking: calendars == null || answer == null,
      isOld: old.isNotEmpty,
      dataFrom: old.contains(null) ? null : old.nonNulls.fold(null, (oldest, from) => oldest == null || from.isBefore(oldest) ? from : oldest),
    );
  }
}

/// The next hours, with the weather that this question asks for. It changes with new values and at the full hour.
final hoursAheadProvider = NotifierProvider.autoDispose.family<HoursAheadNotifier, HoursAnswer, String?>(HoursAheadNotifier.new);
