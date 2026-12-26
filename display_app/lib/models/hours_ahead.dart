import 'package:flutter/foundation.dart';

import '../services/calendar_service.dart';
import '../services/weather_service.dart';

/// An entry of a calendar with a time.
typedef TimedEntry = ({String title, DateTime start, DateTime end, String color});

/// The beginning of the hour in which [time] is. Taken off and not put together again from the parts of the date: in the night in
/// which the clocks are set back there are two hours with the same name.
DateTime hourOf(DateTime time) => time.subtract(Duration(minutes: time.minute, seconds: time.second, milliseconds: time.millisecond, microseconds: time.microsecond));

/// The next hours, with their weather and their entries. Two that say the same are equal, so nobody draws them again.
@immutable
class HoursAhead {
  static const most = 12;

  /// The beginning of the hour that runs now.
  final DateTime start;

  /// One for each hour, null where nobody knows it.
  final List<WeatherHour?> weather;

  /// What touches these hours, the earliest first.
  final List<TimedEntry> entries;

  const HoursAhead._(this.start, this.weather, this.entries);

  factory HoursAhead(DateTime now, {WeatherData? weather, List<CalendarEvent> events = const []}) {
    final start = hourOf(now), end = start.add(const Duration(hours: most));
    final hours = List<WeatherHour?>.filled(most, null);
    for (final hour in weather?.hours ?? const <WeatherHour>[]) {
      final index = hour.start.difference(start).inMinutes / 60;
      if (index >= 0 && index < most) hours[index.floor()] ??= hour;
    }
    // In the present hour it is as warm as the weather part says, as long as that is new: an answer is kept for half an hour in the
    // backend and for ten minutes here.
    if ((hours.first, weather?.at) case (final present?, final at?) when start.difference(at).inMinutes < 45) {
      hours.first = (start: present.start, kind: weather!.visualKind, isNight: weather.isNight, temp: weather.temp, rain: present.rain);
    }
    return HoursAhead._(start, hours, [
      for (final event in events)
        if (!event.isAllDay && event.start.isBefore(end) && (event.end.isAfter(start) || !event.start.isBefore(start)))
          (title: event.title, start: event.start, end: event.end, color: event.calendarColor),
    ]..sort(_inOrder));
  }

  static int _inOrder(TimedEntry a, TimedEntry b) =>
      [a.start.compareTo(b.start), b.end.compareTo(a.end), a.title.compareTo(b.title), a.color.compareTo(b.color)].firstWhere((order) => order != 0, orElse: () => 0);

  bool get hasWeather => weather.any((hour) => hour != null);

  @override
  bool operator ==(Object other) => other is HoursAhead && other.start == start && listEquals(other.weather, weather) && listEquals(other.entries, entries);

  @override
  int get hashCode => Object.hash(start, Object.hashAll(weather), Object.hashAll(entries));
}
