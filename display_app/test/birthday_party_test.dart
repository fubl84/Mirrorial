import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/birthday/birthday.dart';
import 'package:mirrorial_display/festive/birthday/decoration.dart';
import 'package:mirrorial_display/festive/birthday/hourly_show.dart';
import 'package:mirrorial_display/festive/festive.dart';
import 'package:mirrorial_display/festive/greeting.dart';
import 'package:mirrorial_display/festive/room.dart';
import 'package:mirrorial_display/festive/season.dart';
import 'package:mirrorial_display/layout/layout_helpers.dart';
import 'package:mirrorial_display/services/context_service.dart';

import 'support/birthday.dart';
import 'support/display.dart';
import 'support/layouts.dart';
import 'support/look.dart';

/// The birthday itself, on a whole mirror.
void main() {
  setUpAll(prepareDisplay);

  List<Worn> wornBy(WidgetTester tester) => containerOf(tester).read(partyDayProvider).worn;

  group('nothing of the party covers a word, also while the candles are blown out and rockets go up:', () {
    for (final MapEntry(key: name, value: (config, size)) in layouts.entries) {
      for (final (season, birthdays, day) in [
        ('', mia, DateTime(2027, 3, 14)),
        (' at Christmas', const [{'name': 'Mia', 'day': '2026-12-26', 'turning': 9}], DateTime(2026, 12, 26)),
      ]) {
        testMirror('$name$season', (tester) async {
          final clock = clockFrom(tester, day.add(const Duration(hours: 13, minutes: 59, seconds: 52)));
          await pumpMirror(tester, partyBackend(birthdays), config: config, size: size, clock: clock, weather: weatherOf('cloudy'));
          await watch(tester, const Duration(seconds: 7));
          final party = containerOf(tester).read(partyDayProvider), presents = containerOf(tester).read(partyTableProvider);
          for (var i = 0; i < 26; i++) {
            final picture = await drawn(tester);
            for (final (place, text) in linesOf(tester)) {
              final on = picture.within(place.deflate(0.5).intersect(Offset.zero & size));
              expect(on, isNull, reason: 'something is at $on on "$text" at $place, ${clock()}');
            }
            await watch(tester, const Duration(milliseconds: 700));
          }

          final modules = {for (final one in party.worn) one.module};
          final wearers = [for (final module in config['gridLayout']['modules'] as List) if (module['type'] != 'clock' || containerOf(tester).read(roomNeedsProvider)!.shelf) module];
          expect(modules, hasLength(wearers.length), reason: 'every module wears something');
          expect({for (final one in party.worn) one.kind}, hasLength(party.worn.length), reason: 'and each something else');
          expect(party.worn.map((one) => one.kind), contains(Kind.cake));
          final things = [
            for (final one in party.worn) (one.kind.name, one.decoration.covers),
            ('the greeting', party.greeting),
            for (final (i, place) in presents.rooms.indexed) ('presents $i', [place]),
          ];
          for (final (i, (a, placesOfA)) in things.indexed) {
            for (final (b, placesOfB) in things.skip(i + 1)) {
              expect(placesOfA.any((place) => placesOfB.any(place.overlaps)), isFalse, reason: '$a and $b');
            }
          }
        });
      }
    }
  });

  testMirror('no page that turns brings a word under a decoration, from the first page on', (tester) async {
    final config = mirrorOf(4, 8, [('clock', 0, 0, 4, 1), ('module_rotator', 0, 1, 4, 3), ('calendar', 0, 6, 4, 2)]);
    (config['gridLayout']['modules'] as List)[1]['config'] = {
      'rotationSeconds': 6,
      'modules': [{'type': 'daily_brief'}, {'type': 'weather', 'config': {'displayName': 'Musterstadt'}}, {'type': 'calendar', 'config': {'maxItems': 5}}],
    };
    await pumpMirror(tester, partyBackend(), config: config, size: portrait, clock: clockFrom(tester, DateTime(2027, 3, 14, 9, 10)), weather: weatherOf('cloudy'));
    final seen = <Kind>{}, words = <String>{};
    for (var i = 0; i < 450; i++) {
      await tester.pump(const Duration(milliseconds: 100));
      final lines = linesOf(tester);
      words.addAll([for (final (_, text) in lines) text]);
      for (final one in wornBy(tester)) {
        seen.add(one.kind);
        for (final (place, text) in lines) {
          expect(one.decoration.covers.any(place.overlaps), isFalse, reason: '${one.kind.name} on "$text" after ${i / 10} s');
        }
      }
    }
    expect(words, containsAll(['Elternabend', 'Musterstadt', 'Kino']), reason: 'all pages have been there');
    expect(seen, containsAll([Kind.cake, Kind.balloons]));
  });

  testMirror('when the brief gets longer the cake makes room for the words', (tester) async {
    final backend = partyBackend();
    await pumpMirror(tester, backend, config: mirrorOf(4, 8, [('clock', 0, 0, 4, 1), ('daily_brief', 0, 1, 4, 2)]), size: portrait, clock: clockFrom(tester, DateTime(2027, 3, 14, 9, 10)));
    await watch(tester, const Duration(seconds: 5));
    final before = wornBy(tester).firstWhere((one) => one.kind == Kind.cake).decoration.covers.single;
    backend.card = cardOf(['> 16:00 Ben: Schwimmen / Handtuch und Badekappe und die Brille für das Tauchen mitnehmen', '19:00 Elternabend in der Aula der neuen Schule', '20:00 Tanzen gehen', '~ Morgen Regen und Wind am ganzen Tag, erst am Abend Sonne'], until: DateTime(2028));
    containerOf(tester).invalidate(contextSnapshotProvider);
    await watch(tester, const Duration(milliseconds: 2500));
    expect(linesOf(tester).any((line) => line.$1.overlaps(before)), isTrue, reason: 'there are words where the cake was');
    final picture = await drawn(tester);
    for (final (place, text) in linesOf(tester)) {
      expect(picture.within(place.deflate(0.5)), isNull, reason: 'on "$text"');
    }
    expect(wornBy(tester), isNotEmpty);
  });

  testMirror('a brief that has nothing to say wears nothing, and the cake goes to another module', (tester) async {
    final backend = partyBackend();
    await pumpMirror(tester, backend, config: hallMirror(), size: portrait, clock: clockFrom(tester, DateTime(2027, 3, 14, 20, 10)), weather: weatherOf('cloudy'));
    await watch(tester, const Duration(seconds: 5));
    final before = wornBy(tester);
    expect(before.firstWhere((one) => one.kind == Kind.cake).module.type, 'daily_brief');
    backend.card = cardOf(const [], until: DateTime(2028));
    containerOf(tester).invalidate(contextSnapshotProvider);
    await watch(tester, const Duration(seconds: 5));
    final after = wornBy(tester);
    expect(after.map((one) => one.module.type), isNot(contains('daily_brief')));
    expect(after.map((one) => one.kind), contains(Kind.cake));
    expect(after.where(before.contains), hasLength(before.length - 1), reason: 'the others stay where they are');
  });

  group('no decoration stands in a greeting that', () {
    for (final name in ['the hall', 'landscape, fine grid']) {
      testMirror('gets longer because a name is changed, $name', (tester) async {
        final (config, size) = layouts[name]!;
        final backend = partyBackend();
        await pumpMirror(tester, backend, config: {...config, 'system': {'displayLocale': 'en'}}, size: size, clock: clockFrom(tester, DateTime(2027, 3, 14, 9, 10)), weather: weatherOf('cloudy'));
        await watch(tester, const Duration(seconds: 7));
        final party = containerOf(tester).read(partyDayProvider);
        void expectRoom() {
          expect(party.greeting, isNotEmpty);
          for (final one in party.worn) {
            expect(one.decoration.covers.any((cover) => party.greeting.any(cover.overlaps)), isFalse, reason: '${one.kind.name} on "${party.text}"');
          }
        }

        expectRoom();
        backend.birthdays = [{'name': 'Maximiliana-Sophie', 'day': '2027-03-14', 'turning': 40}];
        containerOf(tester).invalidate(contextSnapshotProvider);
        while (!party.text.contains('Maximiliana')) {
          await tester.pump(const Duration(milliseconds: 50));
        }
        expect(party.greeting, isEmpty, reason: 'it is written anew');
        await watch(tester, const Duration(seconds: 6));
        expectRoom();
      });
    }

    for (final MapEntry(key: name, value: (config, size)) in layouts.entries) {
      testMirror('is there in turn with it on Christmas Eve, $name', (tester) async {
        final eve = partyBackend(const [{'name': 'Mia', 'day': '2026-12-24', 'turning': 9}]);
        await pumpMirror(tester, eve, config: config, size: size, clock: clockFrom(tester, DateTime(2026, 12, 24, 19, 10)), weather: weatherOf('cloudy'));
        await watch(tester, const Duration(seconds: 5));
        final room = FestiveRoom.of(gridFor(config, size), size, containerOf(tester).read(roomNeedsProvider)!).greeting!;
        final letters = [for (final column in Greeting.measure(room.size, 'Frohe Weihnachten').covers) column.shift(room.topLeft)];
        expect(wornBy(tester), isNotEmpty);
        for (final one in wornBy(tester)) {
          expect(one.decoration.covers.any((cover) => letters.any(cover.overlaps)), isFalse, reason: one.kind.name);
        }
      });
    }
  });

  testMirror('at midnight the greeting is written and the cake lights up before the candles are blown out', (tester) async {
    final clock = clockFrom(tester, DateTime(2027, 3, 13, 23, 59, 55));
    await pumpMirror(tester, partyBackend(), config: hallMirror(), size: portrait, clock: clock, weather: weatherOf('cloudy'));
    while (clock().day == 13) {
      await tester.pump(const Duration(milliseconds: 50));
    }
    await tester.pump(const Duration(milliseconds: 100));
    final party = containerOf(tester).read(partyDayProvider);
    expect([clock().day, party.text, party.greeting], [14, startsWith('Alles Gute'), isEmpty], reason: 'the pen has not begun');
    await watch(tester, const Duration(seconds: 5));
    expect(party.greeting, isNotEmpty);
    expect(HourlyShow.at(clock()), isNull);
    final cake = wornBy(tester).firstWhere((one) => one.kind == Kind.cake).decoration.covers.single;
    final before = (await drawn(tester)).lightIn(cake);
    await watch(tester, const Duration(milliseconds: 9700));
    expect(HourlyShow.at(clock())?.flame(1), 0);
    final dark = (await drawn(tester)).lightIn(cake);
    await watch(tester, const Duration(seconds: 20));
    final after = (await drawn(tester)).lightIn(cake);
    expect(before, closeTo(after, 0.1 * after), reason: 'all of the cake was there, with burning candles');
    expect(dark, lessThan(0.8 * after));
  });

  testMirror('the drawings of the day are made once, also those of the hourly moment, and none stays behind', (tester) async {
    var made = 0;
    final kept = <ui.Image>{};
    ui.Image.onCreate = (image) {
      made += 1;
      kept.add(image);
    };
    ui.Image.onDispose = kept.remove;
    addTearDown(() => ui.Image.onCreate = ui.Image.onDispose = null);
    var now = clockFrom(tester, DateTime(2027, 3, 14, 9, 57));
    await pumpMirror(tester, partyBackend(), config: hallMirror(), size: portrait, clock: () => now(), weather: weatherOf('cloudy'));
    await watch(tester, const Duration(seconds: 40)); // all pages have been there
    final first = made, worn = wornBy(tester);
    expect(kept.length, lessThanOrEqualTo(7), reason: 'presents, line, decorations, and the greeting with its light');
    await watch(tester, const Duration(minutes: 5));
    expect(made, first + 1, reason: 'the rockets');
    expect(wornBy(tester), worn, reason: 'nothing jumps from one place to another');

    now = clockFrom(tester, DateTime(2027, 3, 14, 23, 59, 50));
    containerOf(tester).invalidate(partyProvider);
    await watch(tester, const Duration(seconds: 20));
    expect(tester.getSize(find.byType(BirthdayLayer)), Size.zero);
    expect(kept, isEmpty);
  });

  for (final (name, birthdays, start) in [
    ('it draws fifteen pictures a second', mia, DateTime(2027, 3, 14, 10, 59, 50)),
    ('at Christmas it needs no pictures of its own', const [{'name': 'Mia', 'day': '2026-12-25', 'turning': null}], DateTime(2026, 12, 25, 10, 59, 50)),
  ]) {
    testMirror('$name, also at the full hour', (tester) async {
      await pumpMirror(tester, partyBackend(birthdays), config: mirrorOf(4, 8, [('clock', 0, 0, 4, 1), ('daily_brief', 0, 1, 4, 3)]), size: portrait, clock: clockFrom(tester, start));
      await countPictures(tester, const Duration(seconds: 5));
      expect(await countPictures(tester, const Duration(seconds: 30)) / 30, closeTo(15, 0.5));
    });
  }

  testMirror('the greeting is written anew at the full hour', (tester) async {
    await pumpMirror(tester, partyBackend(), config: hallMirror(), size: portrait, clock: clockFrom(tester, DateTime(2027, 3, 14, 9, 59, 55)), weather: weatherOf('cloudy'));
    Future<double> wide() async => (await drawn(tester)).within(const Rect.fromLTRB(190, 1000, 890, 1180))?.width ?? 0;
    await watch(tester, const Duration(seconds: 5));
    final whole = await wide();
    await watch(tester, const Duration(milliseconds: 4900)); // the first rocket is on its way, far to the left
    final gone = (await drawn(tester)).within(const Rect.fromLTRB(560, 1000, 890, 1180));
    await watch(tester, const Duration(seconds: 7));
    final half = await wide();
    await watch(tester, const Duration(seconds: 6));
    expect(whole, greaterThan(650));
    expect(gone, isNull);
    expect(half, inExclusiveRange(100, whole - 100));
    expect(await wide(), closeTo(whole, 2));
  });

  testMirror('on Christmas Eve the room belongs to the birthday until the tree lights up, then both greetings take turns', (tester) async {
    final look = PlainLook();
    var now = clockFrom(tester, DateTime(2026, 12, 24, 17, 50));
    await pumpMirror(tester, partyBackend(const [{'name': 'Mia', 'day': '2026-12-24', 'turning': 9}]),
        config: hallMirror(), size: portrait, clock: () => now(), weather: weatherOf('cloudy'), overrides: [look.plugIn]);
    await watch(tester, const Duration(seconds: 4));
    final party = containerOf(tester).read(partyDayProvider);
    (bool, bool) seen() => (party.greeting.isNotEmpty, look.greeting!.$2 > 0);
    expect(seen(), (true, false));
    final all = <(bool, bool)>{};
    now = clockFrom(tester, DateTime(2026, 12, 24, 18, 0, 15));
    for (final (second, birthday, christmas) in [(20, false, true), (40, false, true), (55, true, false), (80, true, false), (100, false, true)]) {
      now = clockFrom(tester, DateTime(2026, 12, 24, 18, 0, second));
      await watch(tester, const Duration(seconds: 1));
      expect(seen(), (birthday, christmas), reason: '$second seconds after the tree has lit up');
    }
    now = clockFrom(tester, DateTime(2026, 12, 24, 19, 1));
    for (var i = 0; i < 100; i++) {
      await watch(tester, const Duration(seconds: 1));
      all.add(seen());
    }
    expect(all, isNot(contains((true, true))), reason: 'never one on the other');
    expect(all, containsAll([(true, false), (false, true)]));
  });

  for (final (names, greetings) in [
    (['Mia', 'Ben'], {'Alles Gute\nMia und Ben'}),
    (['Maximiliana-Sophie', 'Bartholomäus', 'Konstantin'], {'Alles Gute\nMaximiliana-Sophie', 'Alles Gute\nBartholomäus', 'Alles Gute\nKonstantin'}),
  ]) {
    testMirror(greetings.length == 1 ? 'two people get one greeting' : 'long names get a greeting each, one after the other', (tester) async {
      await pumpMirror(tester, partyBackend([for (final name in names) {'name': name, 'day': '2027-03-14', 'turning': null}]),
          config: hallMirror(), size: portrait, clock: clockFrom(tester, DateTime(2027, 3, 14, 9, 10)), weather: weatherOf('cloudy'));
      final seen = <String>{};
      for (var i = 0; i < 40; i++) {
        await watch(tester, const Duration(seconds: 5));
        seen.add(containerOf(tester).read(partyDayProvider).text);
      }
      expect(seen, greetings);
    });
  }

  testMirror('a birthday can be tried out on any day, with two of the moments of a full hour', (tester) async {
    final start = DateTime(2027, 7, 14, 12, 10);
    final config = hallMirror(festive: {
      'birthday': {'enabled': false},
      'tryOut': {'mode': 'birthday', 'until': start.add(tryOutTime).toUtc().toIso8601String()},
    });
    final clock = clockFrom(tester, start);
    await pumpMirror(tester, partyBackend(const []), config: config, size: portrait, clock: clock, weather: weatherOf('cloudy'));
    await watch(tester, const Duration(seconds: 5));
    expect(containerOf(tester).read(partyDayProvider).text, 'Alles Gute\nzum Geburtstag');
    expect(wornBy(tester), isNotEmpty);
    final ends = containerOf(tester).read(partyProvider)!.ends!;
    var moments = 0, isOn = false;
    for (var second = 0; second < 120; second++) {
      final show = HourlyShow.at(start.add(Duration(seconds: second)), ends: ends);
      if (show != null && !isOn) moments += 1;
      isOn = show != null;
    }
    expect(moments, 2);
    expect(isOn, isFalse, reason: 'both come to their end');
    await watch(tester, const Duration(seconds: 118));
    expect(tester.getSize(find.byType(BirthdayLayer)), Size.zero);
  });
}
