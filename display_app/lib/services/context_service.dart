import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../festive/birthday/birthdays.dart';
import '../models/bin_days.dart';
import '../models/brief_card.dart';
import 'backend_client.dart';
import 'config_service.dart';
import 'display_preferences.dart';
import 'polling.dart';

class ContextSnapshot {
  final BriefCard card;
  final List<Birthday> birthdays;
  final List<Collection> bins;

  /// Changes with the events of the calendars, so that the module asks for them at once and not some minutes later.
  final String? events;

  /// When the backend last confirmed this, be it only with "nothing has changed".
  final DateTime answeredAt;

  ContextSnapshot({required this.card, this.birthdays = const [], this.bins = const [], this.events, required this.answeredAt});

  factory ContextSnapshot.fromJson(Map<String, dynamic> json, {required DateTime answeredAt}) {
    return ContextSnapshot(
      card: BriefCard.fromJson(json['card']),
      birthdays: birthdaysFrom(json['birthdays']),
      bins: collectionsFrom(json['bins']),
      events: json['events']?.toString(),
      answeredAt: answeredAt,
    );
  }

  ContextSnapshot confirmedAt(DateTime time) =>
      ContextSnapshot(card: card, birthdays: birthdays, bins: bins, events: events, answeredAt: time);
}

/// The clock of the mirror: for the time, the brief and the festive days. Tests set it.
final briefClockProvider = Provider<DateTime Function()>((ref) => DateTime.now);

/// The name of the settings that are on the glass, as `shown` in config.json. It is set when they are drawn. The backend passes
/// it on to the page: so people there see that the wall is alive and up to date.
final drawnSettingsProvider = StateProvider<String?>((ref) => null);

class ContextService {
  static const _interval = Duration(minutes: 1);

  final Ref ref;
  final _memory = PollMemory<ContextSnapshot?>(PollTracker(maxBackoff: _interval));
  ContextSnapshot? _last;
  String? _etag;

  ContextService(this.ref);

  /// Throws [BackendException] on any failure: a failed request is not an empty card.
  Future<ContextSnapshot> fetchSnapshot() async {
    final config = ref.read(configStreamProvider).value;
    final answer = await ref.read(backendClientProvider).getJsonIfChanged(
          resolveBackendBaseUrl(config),
          '/api/display/context',
          query: {'locale': resolveDisplayLocale(config), if (ref.read(drawnSettingsProvider) case final shown?) 'shown': shown},
          etag: _etag,
        );
    final answeredAt = ref.read(briefClockProvider)();
    final last = _last;
    if (answer == null && last != null) {
      return _last = last.confirmedAt(answeredAt);
    }
    final body = answer?.body;
    if (body is! Map) {
      throw const BackendException('The backend answer had an unexpected shape.');
    }
    final snapshot = ContextSnapshot.fromJson(body.cast<String, dynamic>(), answeredAt: answeredAt);
    _etag = answer?.etag;
    return _last = snapshot;
  }

  /// Null as long as the backend has never answered. It asks at once. A backend that restarts just then takes nothing off the wall.
  Stream<ContextSnapshot?> watchSnapshot() {
    _memory.askNow();
    return pollWithLastGood<ContextSnapshot?>(
      fetch: fetchSnapshot,
      interval: () => _interval,
      placeholder: () => null,
      memory: _memory,
      now: ref.read(briefClockProvider),
    ).map((result) => result.value);
  }
}

final contextServiceProvider = Provider((ref) => ContextService(ref));

final contextSnapshotProvider = StreamProvider.autoDispose<ContextSnapshot?>((ref) {
  final service = ref.watch(contextServiceProvider);
  ref.watch(drawnSettingsProvider); // new settings on the glass are told at once, and not with the next question
  return service.watchSnapshot();
});

/// The card with what is true now. It changes with an answer of the backend and at the moment something on it ends, and
/// who watches it hears nothing in between.
final visibleBriefProvider = Provider.autoDispose<BriefCard>((ref) {
  final snapshot = ref.watch(contextSnapshotProvider).value;
  if (snapshot == null) {
    return BriefCard.empty;
  }
  final now = ref.watch(briefClockProvider)();
  final next = snapshot.card.nextChange(now, answeredAt: snapshot.answeredAt);
  if (next != null) {
    final timer = Timer(next.difference(now), ref.invalidateSelf);
    ref.onDispose(timer.cancel);
  }
  return snapshot.card.at(now, answeredAt: snapshot.answeredAt);
});

/// The bins that are collected next. It changes with an answer of the backend and at midnight. Null as long as the backend has
/// never answered.
final binDaysProvider = Provider.autoDispose<BinDays?>((ref) {
  final snapshot = ref.watch(contextSnapshotProvider).value;
  if (snapshot == null) {
    return null;
  }
  final now = ref.watch(briefClockProvider)().toLocal();
  final timer = Timer(DateTime(now.year, now.month, now.day + 1).difference(now), ref.invalidateSelf);
  ref.onDispose(timer.cancel);
  return BinDays(DateTime(now.year, now.month, now.day), snapshot.bins);
});
