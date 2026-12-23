import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/festive.dart';
import 'package:mirrorial_display/festive/season.dart';
import 'package:mirrorial_display/models/brief_card.dart';
import 'package:mirrorial_display/services/config_service.dart';
import 'package:mirrorial_display/services/context_service.dart';

/// Run this with another TZ, too: the days are those of the clock on the mirror, wherever it hangs.
void main() {
  Map<String, dynamic> christmas(Map<String, dynamic> settings) => {
        'festive': {'christmas': settings},
      };
  bool isOn(Map<String, dynamic> config, DateTime now) => christmasSettings(config).at(now) != null;

  group('the days', () {
    const last = Duration(microseconds: 1);

    test('without settings from the first moment of 23 December to the last one of 27 December', () {
      for (final config in [
        <String, dynamic>{},
        {'festive': null},
        {'festive': 'yes'},
        christmas({}),
        christmas({'from': '12-31', 'to': '02-30'}), // half a range would be on for most of the year
        christmas({'from': 23, 'to': '27.12.'}),
      ]) {
        expect(isOn(config, DateTime(2026, 12, 23).subtract(last)), isFalse, reason: '$config');
        expect(isOn(config, DateTime(2026, 12, 23)), isTrue, reason: '$config');
        expect(isOn(config, DateTime(2026, 12, 28).subtract(last)), isTrue, reason: '$config');
        expect(isOn(config, DateTime(2026, 12, 28)), isFalse, reason: '$config');
      }
    });

    test('are those of the time zone of the mirror', () {
      expect(isOn({}, DateTime(2026, 12, 23).toUtc()), isTrue);
      expect(isOn({}, DateTime(2026, 12, 23).toUtc().subtract(last)), isFalse);
      expect(isOn({}, DateTime(2026, 12, 28).toUtc().subtract(last)), isTrue);
      expect(isOn({}, DateTime(2026, 12, 28).toUtc()), isFalse);
    });

    test('can go over New Year', () {
      final config = christmas({'from': '12-06', 'to': '01-06'});
      expect(
        [(2026, 12, 5), (2026, 12, 6), (2026, 12, 31), (2027, 1, 1), (2027, 1, 6), (2027, 1, 7), (2027, 7, 1)].map((day) => isOn(config, DateTime(day.$1, day.$2, day.$3, 12))),
        [false, true, true, true, true, false, false],
      );
    });

    test('can be a single one', () {
      final config = christmas({'from': '12-24', 'to': '12-24'});
      expect([23, 24, 25].map((day) => isOn(config, DateTime(2026, 12, day, 12))), [false, true, false]);
    });

    test('can start or end on 29 February, also in a year without it', () {
      final to = christmas({'from': '02-20', 'to': '02-29'});
      final from = christmas({'from': '02-29', 'to': '03-03'});
      expect([DateTime(2028, 2, 29, 12), DateTime(2028, 3, 1), DateTime(2027, 2, 28, 23, 59), DateTime(2027, 3, 1)].map((day) => isOn(to, day)), [true, false, true, false]);
      expect([DateTime(2028, 2, 28, 12), DateTime(2028, 2, 29), DateTime(2027, 2, 28, 23, 59), DateTime(2027, 3, 1)].map((day) => isOn(from, day)), [false, true, false, true]);
    });

    test('do not count when it is switched off', () {
      expect(isOn(christmas({'enabled': false}), DateTime(2026, 12, 24)), isFalse);
    });
  });

  test('the look is the one of the settings, and the village without one', () {
    LookName? lookOf(Map<String, dynamic> config) => christmasSettings(config).at(DateTime(2026, 12, 25))?.look;
    expect(lookOf({}), LookName.village);
    expect(lookOf(christmas({'look': 'village'})), LookName.village);
    expect(lookOf(christmas({'look': 'paper'})), LookName.paper);
    expect(lookOf(christmas({'look': 'glass'})), LookName.village);
    expect(lookOf(christmas({'look': 7})), LookName.village);
  });

  group('Christmas Eve', () {
    DateTime? lightsUp(Map<String, dynamic> config, DateTime now) => christmasSettings(config).at(now)?.evening?.lightsUp;

    test('is all of 24 December, and the tree lights up at six by the clock of the mirror', () {
      final six = DateTime(2026, 12, 24, 18);
      for (final now in [DateTime(2026, 12, 24), DateTime(2026, 12, 24, 17, 59), six, DateTime(2026, 12, 24, 23, 59, 59)]) {
        expect(lightsUp({}, now), six, reason: '$now');
        expect(lightsUp({}, now.toUtc()), six, reason: '$now');
      }
      for (final now in [DateTime(2026, 12, 23, 23, 59, 59), DateTime(2026, 12, 25), DateTime(2026, 12, 27, 18)]) {
        expect(christmasSettings({}).at(now), isNotNull);
        expect(lightsUp({}, now), isNull, reason: '$now');
      }
    });

    test('is no special day when Christmas is not on that day', () {
      final now = DateTime(2026, 12, 24, 18, 30);
      expect(christmasSettings(christmas({'from': '12-25', 'to': '12-27'})).at(now), isNull);
      expect(christmasSettings(christmas({'enabled': false})).at(now), isNull);
      expect(lightsUp(christmas({'from': '12-01', 'to': '01-06'}), now), DateTime(2026, 12, 24, 18));
    });
  });

  group('the try-out', () {
    final start = DateTime(2026, 7, 14, 12);
    Map<String, dynamic> tryOut(DateTime until, {bool enabled = true, String mode = 'christmas'}) => {
          'festive': {
            'christmas': {'enabled': enabled},
            'tryOut': {'mode': mode, 'until': until.toUtc().toIso8601String()},
          },
        };

    test('is on for two minutes on any day, also when Christmas is switched off', () {
      for (final enabled in [true, false]) {
        final config = tryOut(start.add(tryOutTime), enabled: enabled);
        expect(isOn(config, start), isTrue);
        expect(isOn(config, start.add(const Duration(seconds: 119))), isTrue);
        expect(isOn(config, start.add(tryOutTime)), isFalse);
      }
    });

    test('shows the look that was asked for, also when another one is saved', () {
      final until = start.add(tryOutTime);
      final config = {
        'festive': {
          'christmas': {'look': 'village'},
          'tryOut': {'mode': 'christmas', 'look': 'paper', 'until': until.toUtc().toIso8601String()},
        },
      };
      expect(christmasSettings(config).at(start)?.look, LookName.paper);
      expect(christmasSettings(tryOut(until)).at(start)?.look, LookName.village);
    });

    test('of Christmas Eve lights the tree after some seconds, on any day', () {
      final settings = christmasSettings(tryOut(start.add(tryOutTime), mode: 'christmas_eve'));
      expect(settings.at(start)?.evening?.lightsUp.difference(start), tryOutDark);
      expect(settings.at(start.add(const Duration(seconds: 119)))?.evening?.lightsUp.difference(start), tryOutDark);
      expect(settings.at(start)?.evening?.ends.difference(start), tryOutTime);
      expect(settings.at(start.add(tryOutTime)), isNull);
    });

    test('of any other day shows the lit tree, also on the morning of 24 December', () {
      final morning = DateTime(2026, 12, 24, 9);
      final settings = christmasSettings(tryOut(morning.add(tryOutTime)));
      expect(settings.at(morning), (look: LookName.village, evening: null));
      expect(settings.at(morning.add(tryOutTime))?.evening?.lightsUp, DateTime(2026, 12, 24, 18));
    });

    test('does not come back when the clock of the board starts in the past', () {
      expect(isOn(tryOut(start.add(tryOutTime)), start.subtract(const Duration(minutes: 40))), isFalse);
    });

    test('of something that this version does not know is none', () {
      expect(isOn(tryOut(start.add(tryOutTime), mode: 'easter'), start), isFalse);
      expect(isOn({'festive': {'tryOut': {'mode': 'christmas', 'until': 'soon'}}}, start), isFalse);
    });
  });

  group('looking again', () {
    late DateTime now;
    late List<_Alarm> alarms;
    late StreamController<ContextSnapshot?> backend;
    late StreamController<Map<String, dynamic>> config;
    late ProviderContainer container;

    /// Christmas on the mirror, with every timer that is set for it. The backend answers when the test says so.
    Future<void> hang(DateTime start, [Map<String, dynamic> settings = const {}]) async {
      now = start;
      alarms = [];
      backend = StreamController();
      config = StreamController();
      container = ProviderContainer(overrides: [
        briefClockProvider.overrideWithValue(() => now),
        contextSnapshotProvider.overrideWith((ref) => backend.stream),
        configStreamProvider.overrideWith((ref) => config.stream),
      ]);
      addTearDown(container.dispose);
      container.listen(christmasProvider, (_, __) {});
      config.add(settings);
      await pumpEventQueue();
    }

    void testDays(String description, Future<void> Function() body) => test(
          description,
          () => runZoned(body, zoneSpecification: ZoneSpecification(createTimer: (self, parent, zone, duration, callback) {
            if (duration == Duration.zero) return parent.createTimer(zone, duration, callback);
            final alarm = _Alarm(duration, callback);
            alarms.add(alarm);
            return alarm;
          })),
        );

    List<Duration> waiting() => [for (final alarm in alarms) if (alarm.isActive) alarm.after];
    bool isChristmas() => container.read(christmasProvider) != null;

    testDays('needs no timer on the days on which nothing can change', () async {
      for (final day in [DateTime(2026, 7, 14, 12), DateTime(2026, 12, 21, 23, 59), DateTime(2026, 12, 28), DateTime(2027, 1, 1)]) {
        await hang(day);
        expect(isChristmas(), isFalse);
        expect(waiting(), isEmpty, reason: '$day');
      }
      await hang(DateTime(2026, 12, 24), christmas({'enabled': false}));
      expect([isChristmas(), waiting()], [false, isEmpty]);
    });

    testDays('starts and ends at midnight, also when the backend does not answer', () async {
      await hang(DateTime(2026, 12, 22, 21));
      expect([isChristmas(), waiting()], [false, [const Duration(hours: 3)]]);
      now = DateTime(2026, 12, 23);
      alarms.last.ring();
      expect(isChristmas(), isTrue);

      await hang(DateTime(2026, 12, 27, 21));
      expect([isChristmas(), waiting()], [true, [const Duration(hours: 3)]]);
      now = DateTime(2026, 12, 28);
      alarms.last.ring();
      expect([isChristmas(), waiting()], [false, isEmpty]);
    });

    testDays('sees with the next answer of the backend that the clock of the board was wrong', () async {
      await hang(DateTime(2026, 7, 14));
      expect(isChristmas(), isFalse);
      now = DateTime(2026, 12, 24, 7);
      backend.add(ContextSnapshot(card: BriefCard.empty, birthdayContext: null, answeredAt: now));
      await pumpEventQueue();
      expect(isChristmas(), isTrue);
    });

    testDays('follows new settings at once', () async {
      await hang(DateTime(2026, 12, 6, 12));
      expect(isChristmas(), isFalse);
      config.add(christmas({'from': '12-06', 'to': '01-06'}));
      await pumpEventQueue();
      expect(isChristmas(), isTrue);
      config.add(christmas({'enabled': false, 'from': '12-06', 'to': '01-06'}));
      await pumpEventQueue();
      expect([isChristmas(), waiting()], [false, isEmpty]);
    });

    testDays('ends a try-out by itself, also after a restart in the middle', () async {
      final asked = DateTime(2026, 7, 14, 12);
      final settings = {
        'festive': {'tryOut': {'mode': 'christmas', 'until': asked.add(tryOutTime).toUtc().toIso8601String()}},
      };
      await hang(asked.add(const Duration(seconds: 1)), settings);
      expect([isChristmas(), waiting()], [true, [const Duration(seconds: 119)]]);

      await hang(asked.add(const Duration(seconds: 90)), settings);
      expect([isChristmas(), waiting()], [true, [const Duration(seconds: 30)]]);
      now = asked.add(tryOutTime);
      alarms.last.ring();
      expect([isChristmas(), waiting()], [false, isEmpty]);

      await hang(asked.add(const Duration(days: 1)), settings);
      expect([isChristmas(), waiting()], [false, isEmpty]);
    });
  });
}

class _Alarm implements Timer {
  final Duration after;
  final void Function() _callback;

  @override
  bool isActive = true;

  _Alarm(this.after, this._callback);

  void ring() {
    isActive = false;
    _callback();
  }

  @override
  void cancel() => isActive = false;

  @override
  int get tick => 0;
}
