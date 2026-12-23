import 'dart:async';

import 'package:flutter_test/flutter_test.dart';

/// Every timer that was set in a [testAlarms].
final List<Alarm> alarms = [];

/// A test in which no time passes: it rings the timers itself.
void testAlarms(String description, Future<void> Function() body) => test(description, () {
      alarms.clear();
      return runZoned(body, zoneSpecification: ZoneSpecification(createTimer: (self, parent, zone, duration, callback) {
        if (duration == Duration.zero) return parent.createTimer(zone, duration, callback);
        final alarm = Alarm(duration, callback);
        alarms.add(alarm);
        return alarm;
      }));
    });

List<Duration> waiting() => [for (final alarm in alarms) if (alarm.isActive) alarm.after];

class Alarm implements Timer {
  final Duration after;
  final void Function() _callback;

  @override
  bool isActive = true;

  Alarm(this.after, this._callback);

  void ring() {
    isActive = false;
    _callback();
  }

  @override
  void cancel() => isActive = false;

  @override
  int get tick => 0;
}
