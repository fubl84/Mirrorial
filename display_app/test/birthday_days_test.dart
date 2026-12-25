import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/birthday/birthday.dart';
import 'package:mirrorial_display/festive/birthday/birthdays.dart';
import 'package:mirrorial_display/festive/birthday/countdown.dart';
import 'package:mirrorial_display/festive/birthday/line.dart';
import 'package:mirrorial_display/festive/season.dart';
import 'package:mirrorial_display/models/brief_card.dart';
import 'package:mirrorial_display/services/config_service.dart';
import 'package:mirrorial_display/services/context_service.dart';

import 'support/alarms.dart';

/// Run this with another TZ, too: the days are those of the clock on the mirror, wherever it hangs.
void main() {
  const last = Duration(microseconds: 1);
  Birthday of(String name, int year, int month, int day) => (name: name, day: DateTime(year, month, day), turning: null);
  final mia = of('Mia', 2027, 3, 14);

  /// "in 3: Mia" or "today: Mia, then in 2: Ben".
  String? seen(DateTime now, List<Birthday> birthdays) {
    final party = Party.at(now, birthdays);
    if (party == null) return null;
    return [
      if (party.today.isNotEmpty) 'today: ${[for (final (:name, :turning) in party.today) turning == null ? name : '$name $turning'].join(', ')}',
      if (party.coming.isNotEmpty) 'in ${party.days}: ${party.coming.join(', ')}',
    ].join(', then ');
  }

  group('a birthday is on the mirror', () {
    test('from the first moment of the third day before to its own last one', () {
      expect(seen(DateTime(2027, 3, 11).subtract(last), [mia]), isNull);
      expect(seen(DateTime(2027, 3, 11), [mia]), 'in 3: Mia');
      expect(seen(DateTime(2027, 3, 12), [mia]), 'in 2: Mia');
      expect(seen(DateTime(2027, 3, 14).subtract(last), [mia]), 'in 1: Mia');
      expect(seen(DateTime(2027, 3, 14), [mia]), 'today: Mia');
      expect(seen(DateTime(2027, 3, 15).subtract(last), [mia]), 'today: Mia');
      expect(seen(DateTime(2027, 3, 15), [mia]), isNull);
    });

    test('by the calendar on the wall, also when the time is given in UTC', () {
      expect(seen(DateTime(2027, 3, 14).toUtc(), [mia]), 'today: Mia');
      expect(seen(DateTime(2027, 3, 14).toUtc().subtract(last), [mia]), 'in 1: Mia');
    });

    test('over New Year, over the end of February and over the change of the clocks', () {
      expect(seen(DateTime(2026, 12, 30, 12), [of('Ben', 2027, 1, 1)]), 'in 2: Ben');
      expect(seen(DateTime(2028, 2, 27, 12), [of('Ben', 2028, 2, 29)]), 'in 2: Ben');
      expect(seen(DateTime(2027, 2, 27, 12), [of('Ben', 2027, 3, 1)]), 'in 2: Ben');
      for (final (month, day) in [(3, 28), (10, 31), (3, 14), (11, 7)]) {
        expect(seen(DateTime(2027, month, day - 1, 23, 30), [of('Ben', 2027, month, day)]), 'in 1: Ben');
        expect(seen(DateTime(2027, month, day - 1, 0, 30), [of('Ben', 2027, month, day)]), 'in 1: Ben');
      }
    });

    test('together with the other one on the same day, and one after the other when they are close', () {
      final ben = of('Ben', 2027, 3, 14), lena = of('Lena', 2027, 3, 16);
      expect(seen(DateTime(2027, 3, 13), [mia, ben]), 'in 1: Mia, Ben');
      expect(seen(DateTime(2027, 3, 14), [mia, ben]), 'today: Mia, Ben');
      expect(seen(DateTime(2027, 3, 13), [mia, lena]), 'in 1: Mia');
      expect(seen(DateTime(2027, 3, 14), [mia, lena]), 'today: Mia, then in 2: Lena');
      expect(seen(DateTime(2027, 3, 15), [mia, lena]), 'in 1: Lena');
    });

    test('with the age when the profile allows it, and one age for several people only when all get it', () {
      Birthday turning(String name, int? age) => (name: name, day: mia.day, turning: age);
      expect(seen(mia.day, [turning('Mia', 9), turning('Ben', null)]), 'today: Mia 9, Ben');
      int? shown(List<Birthday> birthdays) => ageOf(Party.at(mia.day, birthdays)!.today);
      expect([shown([turning('Mia', 9)]), shown([mia]), shown([turning('Mia', 9), turning('Ben', 9)])], [9, null, 9]);
      expect([shown([turning('Mia', 9), turning('Ben', null)]), shown([turning('Mia', 9), turning('Ben', 7)])], [null, null]);
    });

    test('unless it is switched off', () {
      expect(birthdaySettings({}).at(DateTime(2027, 3, 13), [mia]), isNotNull);
      expect(birthdaySettings({'festive': 'yes'}).at(DateTime(2027, 3, 13), [mia]), isNotNull);
      expect(birthdaySettings({'festive': {'birthday': {'enabled': false}}}).at(DateTime(2027, 3, 13), [mia]), isNull);
    });
  });

  test('a backend from before the update, and one that sends rubbish, has no birthdays', () {
    for (final json in [null, {}, 'Mia', [null, 'Mia', {'name': 'Mia'}, {'name': 'Mia', 'day': 'soon'}]]) {
      expect(birthdaysFrom(json), isEmpty);
    }
    expect(birthdaysFrom([{'name': 'Mia', 'day': '2027-03-14', 'turning': 9}]), [(name: 'Mia', day: DateTime(2027, 3, 14), turning: 9)]);
  });

  group('the presents', () {
    final countdown = Countdown.to(DateTime(2027, 3, 14));
    int standing(DateTime now, int count) => countdown.arrivals(count).where((arrival) => countdown.isThere(arrival, now)).length;

    test('become more every day, never less, and all are there on the birthday', () {
      for (var count = 1; count <= 14; count++) {
        var before = 0;
        final evenings = <int>[];
        for (var now = DateTime(2027, 3, 11); now.isBefore(DateTime(2027, 3, 14)); now = now.add(const Duration(minutes: 10))) {
          final there = standing(now, count);
          expect(there, greaterThanOrEqualTo(before));
          before = there;
          if (now.hour == 22 && now.minute == 0) evenings.add(there);
        }
        expect(standing(DateTime(2027, 3, 14), count), count);
        expect(evenings.toSet().length, count >= 3 ? 3 : lessThanOrEqualTo(count + 1), reason: '$evenings of $count');
      }
      expect(standing(DateTime(2027, 3, 11), 12), 1, reason: 'the first one is there in the morning');
    });

    test('come with a visit of their own, by day', () {
      final arrivals = countdown.arrivals(12).where((arrival) => arrival.number != null).toList();
      expect(arrivals.toSet().length, arrivals.length);
      for (final arrival in arrivals) {
        final hours = [for (var day = 11; day < 14; day++) for (var minute = 0; minute < 1440; minute += 30) DateTime(2027, 3, day, 0, minute)]
            .where((time) => countdown.visitAt(time) == (day: arrival.day, number: arrival.number, from: time));
        expect(hours.single.hour, inInclusiveRange(7, 21));
      }
    });

    test('a guest comes every half an hour from 7 to 21 o\'clock, and nobody at night', () {
      expect(countdown.visitAt(DateTime(2027, 3, 11, 2))?.from, DateTime(2027, 3, 11, 7));
      expect(countdown.visitAt(DateTime(2027, 3, 11, 7, 0, 9))?.from, DateTime(2027, 3, 11, 7));
      expect(countdown.visitAt(DateTime(2027, 3, 11, 7, 0, 10))?.from, DateTime(2027, 3, 11, 7, 30));
      expect(countdown.visitAt(DateTime(2027, 3, 11, 21, 1))?.from, DateTime(2027, 3, 12, 7));
      expect(countdown.visitAt(DateTime(2027, 3, 13, 21, 1)), isNull);
    });
  });

  group('a try-out', () {
    final start = DateTime(2026, 7, 14, 12);
    Map<String, dynamic> tryOut(String mode, {Map<String, dynamic> more = const {}}) => {
          'festive': {...more, 'tryOut': {'mode': mode, 'until': start.add(tryOutTime).toUtc().toIso8601String()}},
        };

    test('of the days before shows all three in two minutes, with the name of the next birthday', () {
      final settings = birthdaySettings(tryOut('birthday_before'));
      final birthdays = [mia, of('Ben', 2026, 11, 2)];
      expect([0, 39, 40, 79, 80, 119].map((second) => settings.at(start.add(Duration(seconds: second)), birthdays)?.days), [3, 3, 2, 2, 1, 1]);
      expect(settings.at(start, birthdays)?.coming, ['Ben']);
      expect(settings.at(start.add(tryOutTime), birthdays), isNull);
      final countdown = settings.at(start, birthdays)!.countdown;
      final guests = {for (var second = 0; second < 120; second++) countdown.visitAt(start.add(Duration(seconds: second)))};
      expect(guests, hasLength(greaterThanOrEqualTo(12)));
      expect(countdown.arrivals(12).where((arrival) => countdown.isThere(arrival, start.add(const Duration(milliseconds: 119999)))), hasLength(12));
    });

    test('of the day has all presents, also without a birthday and with birthdays switched off', () {
      final party = birthdaySettings(tryOut('birthday', more: {'birthday': {'enabled': false}})).at(start, const [])!;
      expect(party.today, [(name: '', turning: null)]);
      expect(party.ends!.difference(start), tryOutTime);
      expect(party.countdown.arrivals(12).every((arrival) => party.countdown.isThere(arrival, start)), isTrue);
    });

    test('of Christmas is none of a birthday', () => expect(birthdaySettings(tryOut('christmas')).at(start, [mia]), isNull));
  });

  group('looking again', () {
    late DateTime now;
    late StreamController<ContextSnapshot?> backend;
    late ProviderContainer container;

    Future<void> hang(DateTime start, List<Birthday> birthdays, [Map<String, dynamic> settings = const {}]) async {
      now = start;
      alarms.clear();
      backend = StreamController()..add(ContextSnapshot(card: BriefCard.empty, birthdays: birthdays, answeredAt: now));
      container = ProviderContainer(overrides: [
        briefClockProvider.overrideWithValue(() => now),
        contextSnapshotProvider.overrideWith((ref) => backend.stream),
        configStreamProvider.overrideWith((ref) => Stream.value({...settings, 'festive': {'animations': true, ...?settings['festive'] as Map?}})),
      ]);
      addTearDown(container.dispose);
      container.listen(partyProvider, (_, __) {});
      container.listen(visitProvider, (_, __) {});
      await pumpEventQueue();
    }

    testAlarms('needs no timer on the days on which nothing can change', () async {
      for (final (day, settings) in [
        (DateTime(2027, 3, 9, 23, 59), <String, dynamic>{}),
        (DateTime(2027, 3, 15), <String, dynamic>{}),
        (DateTime(2027, 3, 13), {'festive': {'birthday': {'enabled': false}}}),
      ]) {
        await hang(day, [mia], settings);
        expect([container.read(partyProvider), waiting()], [null, isEmpty], reason: '$day');
      }
      await hang(DateTime(2027, 3, 13), const []);
      expect([container.read(partyProvider), waiting()], [null, isEmpty]);
    });

    testAlarms('changes at midnight, also when the backend does not answer', () async {
      await hang(DateTime(2027, 3, 10, 21), [mia]);
      expect([container.read(partyProvider), waiting()], [null, [const Duration(hours: 3)]]);
      now = DateTime(2027, 3, 11);
      alarms.last.ring();
      expect(container.read(partyProvider)?.days, 3);

      await hang(DateTime(2027, 3, 14, 21), [mia]);
      expect(container.read(partyProvider)?.today, [(name: 'Mia', turning: null)]);
      expect(waiting(), [const Duration(hours: 3)]);
      now = DateTime(2027, 3, 15);
      alarms.last.ring();
      expect([container.read(partyProvider), waiting()], [null, isEmpty]);
    });

    testAlarms('follows a clock that is set right after the start, in both directions', () async {
      Future<void> setClock(DateTime to) async {
        now = to;
        backend.add(ContextSnapshot(card: BriefCard.empty, birthdays: [mia], answeredAt: now));
        await pumpEventQueue();
      }

      await hang(DateTime(2027, 2, 20, 4), [mia]); // when the mirror was switched off
      expect([container.read(partyProvider), waiting()], [null, isEmpty]);
      await setClock(DateTime(2027, 3, 12, 9, 30, 2));
      expect([container.read(partyProvider)?.days, container.read(visitProvider)?.from], [2, DateTime(2027, 3, 12, 9, 30)]);
      await setClock(DateTime(2027, 3, 14, 8));
      expect([container.read(partyProvider)?.today, container.read(visitProvider)], [[(name: 'Mia', turning: null)], null]);
      expect(waiting(), [const Duration(hours: 16)]);
      await setClock(DateTime(2027, 2, 20, 4));
      expect([container.read(partyProvider), container.read(visitProvider), waiting()], [null, null, isEmpty]);
    });

    testAlarms('wakes for a guest and goes to sleep again', () async {
      await hang(DateTime(2027, 3, 12, 9, 10), [mia]);
      expect(container.read(visitProvider), isNull);
      expect(waiting(), contains(const Duration(minutes: 20)));
      now = DateTime(2027, 3, 12, 9, 30);
      alarms.last.ring();
      expect(container.read(visitProvider)?.from, now);
      now = now.add(Countdown.visitTime);
      alarms.last.ring();
      expect(container.read(visitProvider), isNull);
    });
  });

  group('the line says', () {
    test('whose birthday it is', () {
      String whose(List<String> names, String locale) => lineOf(names, 3, locale).whose;
      expect(whose(['Mia'], 'de'), 'Mias Geburtstag');
      expect([for (final name in ['Jonas', 'Max', 'Fritz', 'Alice']) whose([name], 'de')], ['Jonas’ Geburtstag', 'Max’ Geburtstag', 'Fritz’ Geburtstag', 'Alice’ Geburtstag']);
      expect(whose(['Mia', 'Ben'], 'de'), 'Mias und Bens Geburtstag');
      expect(whose(['Mia', 'Ben', 'Jonas'], 'de'), 'Mias, Bens und Jonas’ Geburtstag');
      expect(whose(['Mia', 'Ben'], 'en'), 'Mia’s and Ben’s birthday');
      expect([whose([''], 'de'), whose([''], 'en')], ['Geburtstag', 'Birthday']);
    });

    test('and when', () {
      expect([for (var days = 0; days < 4; days++) lineOf(['Mia'], days, 'de').when], ['heute', 'morgen', 'in 2 Tagen', 'in 3 Tagen']);
      expect([for (var days = 0; days < 4; days++) lineOf(['Mia'], days, 'en').when], ['today', 'tomorrow', 'in 2 days', 'in 3 days']);
    });
  });
}
