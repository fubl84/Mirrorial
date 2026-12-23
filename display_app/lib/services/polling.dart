import 'dart:async';

import 'package:flutter/foundation.dart';

import 'backend_client.dart';

/// Decides how long to wait before the next poll and whether the data on screen counts as stale.
///
///  - all good: poll every [baseInterval]
///  - a poll failed: try again soon ([firstRetry]), then back off (x2 each time) up to [maxBackoff], so a
///    backend that is restarting is picked up quickly and one that is down is not hammered
///  - failing for at least [staleAfter]: the data on screen is marked stale. One lost packet is not an outage.
class PollTracker {
  final Duration staleAfter;
  final Duration firstRetry;
  final Duration maxBackoff;

  int failures = 0;
  DateTime? firstFailureAt;
  DateTime? lastSuccessAt;

  PollTracker({
    this.staleAfter = const Duration(minutes: 2),
    this.firstRetry = const Duration(seconds: 15),
    this.maxBackoff = const Duration(minutes: 10),
  });

  void recordSuccess(DateTime now) {
    failures = 0;
    firstFailureAt = null;
    lastSuccessAt = now;
  }

  void recordFailure(DateTime now) {
    failures += 1;
    firstFailureAt ??= now;
  }

  Duration nextDelay(Duration baseInterval) {
    if (failures == 0) {
      return baseInterval;
    }
    final ceiling = baseInterval > maxBackoff ? baseInterval : maxBackoff;
    final exponent = (failures - 1).clamp(0, 20);
    final delay = firstRetry * (1 << exponent);
    return delay > ceiling ? ceiling : delay;
  }

  /// Null while the data is current (or the trouble is too recent to matter).
  StaleInfo? staleInfo(DateTime now) {
    final since = firstFailureAt;
    if (since == null || now.difference(since) < staleAfter) {
      return null;
    }
    return StaleInfo(lastSuccessAt);
  }
}

/// One value from the backend plus, if it is not current, how stale it is.
class PollResult<T> {
  final T value;
  final StaleInfo? stale;

  const PollResult(this.value, [this.stale]);
}

/// What the last question has brought. It can outlive the part that asks: a page that comes round again shows this at once,
/// and asks only when it is time.
class PollMemory<T> {
  final PollTracker tracker;
  PollResult<T>? _good;
  DateTime? _askedAt;
  Future<void>? _asking;

  PollMemory([PollTracker? tracker]) : tracker = tracker ?? PollTracker();

  T? get value => _good?.value;

  /// For a question that has changed: the next one to ask does not wait. What is known stays until the answer is there.
  void askNow() => _askedAt = null;

  /// Two that ask at the same time share the answer.
  Future<void> _ask(Future<T> Function() fetch, DateTime Function() now, void Function(String) log) =>
      _asking ??= _fetch(fetch, now, log).whenComplete(() => _asking = null);

  Future<void> _fetch(Future<T> Function() fetch, DateTime Function() now, void Function(String) log) async {
    try {
      _good = PollResult(await fetch());
      tracker.recordSuccess(now());
    } catch (error) {
      tracker.recordFailure(now());
      log('[backend] poll failed (${tracker.failures}x): $error');
    }
    _askedAt = now();
  }

  PollResult<T> _result(T Function() placeholder, DateTime now) => switch (_good) {
        final good? => PollResult(good.value, tracker.staleInfo(now)),
        // Nothing on screen needs protection: no spinner that would run for the whole stale delay.
        null => PollResult(placeholder(), StaleInfo(tracker.lastSuccessAt)),
      };

  Duration _untilDue(Duration interval, DateTime now) {
    final askedAt = _askedAt;
    if (askedAt == null) {
      return Duration.zero;
    }
    final passed = now.difference(askedAt);
    return passed.isNegative ? Duration.zero : tracker.nextDelay(interval) - passed; // negative: the clock was set back
  }
}

/// The memories of the parts that can stand on the mirror more than once, by what they ask.
class PollMemories<T> {
  static const _most = 20;

  final PollTracker Function() _newTracker;
  final _all = <String, PollMemory<T>>{};

  PollMemories([this._newTracker = PollTracker.new]);

  PollMemory<T> of(String question) {
    final memory = _all.remove(question) ?? PollMemory<T>(_newTracker());
    _all[question] = memory;
    if (_all.length > _most) {
      _all.remove(_all.keys.first);
    }
    return memory;
  }
}

/// Polls forever and never lets an outage wipe the screen:
///  - success -> the new value
///  - failure -> nothing at first (the old value stays on screen); once the outage has lasted [PollTracker.staleAfter]
///    the last good value again, now marked stale. Without any good value yet, [placeholder] is shown at once,
///    marked stale.
///  - what [memory] still knows from before comes first, and the next question waits until it is due
///
/// It ends when the subscriber cancels. [startTimer] and [now] can be replaced in tests.
Stream<PollResult<T>> pollWithLastGood<T>({
  required Future<T> Function() fetch,
  required Duration Function() interval,
  required T Function() placeholder,
  PollMemory<T>? memory,
  DateTime Function() now = DateTime.now,
  Timer Function(Duration, void Function()) startTimer = Timer.new,
  void Function(String message)? log,
}) {
  final known = memory ?? PollMemory<T>();
  late final StreamController<PollResult<T>> results;
  Timer? next;

  Future<void> ask() async {
    await known._ask(fetch, now, log ?? debugPrint);
    if (!results.hasListener) {
      return;
    }
    final result = known._result(placeholder, now());
    if (known.tracker.failures == 0 || result.stale != null) {
      results.add(result);
    }
    next = startTimer(known.tracker.nextDelay(interval()), ask);
  }

  Future<void> begin() async {
    await null; // the settings with the address of the backend can come in the same moment
    if (!results.hasListener) {
      return;
    }
    if (known._good != null || known._askedAt != null) {
      results.add(known._result(placeholder, now()));
    }
    final wait = known._untilDue(interval(), now());
    if (wait <= Duration.zero) {
      return ask();
    }
    next = startTimer(wait, ask);
  }

  results = StreamController(onListen: begin, onCancel: () => next?.cancel());
  return results.stream;
}
