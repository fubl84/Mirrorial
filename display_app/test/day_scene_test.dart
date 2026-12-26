import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mirrorial_display/festive/birthday/birthday.dart';
import 'package:mirrorial_display/festive/festive.dart';
import 'package:mirrorial_display/festive/season.dart';
import 'package:mirrorial_display/services/config_service.dart';
import 'package:mirrorial_display/services/day_scene.dart';
import 'package:mirrorial_display/services/ha_service.dart';
import 'package:mirrorial_display/services/slow_clock.dart';
import 'package:mirrorial_display/widgets/flex_grid.dart';
import 'package:mirrorial_display/widgets/modules/calendar_module.dart';
import 'package:mirrorial_display/widgets/modules/clock_module.dart';
import 'package:mirrorial_display/widgets/modules/daily_brief_module.dart';
import 'package:mirrorial_display/widgets/modules/ha_module.dart';
import 'package:mirrorial_display/widgets/modules/travel_time_module.dart';
import 'package:mirrorial_display/widgets/modules/weather_module.dart';

import 'support/birthday.dart';
import 'support/departures.dart';
import 'support/display.dart';
import 'support/home_assistant.dart';
import 'support/hours.dart';
import 'support/house.dart';
import 'support/layouts.dart';
import 'support/pictures.dart';
import 'support/times.dart';

/// Counts how often it was asked for the events.
class CountingFamily extends FakeBackend {
  int askedForEvents = 0;

  CountingFamily({super.card, super.events});

  @override
  http.Client get client {
    final rest = super.client;
    return MockClient((request) {
      if (request.url.path == '/api/display/calendar/events') askedForEvents += 1;
      return rest.get(request.url, headers: request.headers);
    });
  }
}

void main() {
  setUpAll(prepareDisplay);

  final day = DateTime(2026, 3, 18);
  DateTime at(int hour, [int minute = 0, int second = 0]) => DateTime(day.year, day.month, day.day, hour, minute, second);
  Map<String, dynamic> event(String title, DateTime start) => timed(title, start, start.add(const Duration(hours: 1)));
  FakeBackend family() => FakeBackend(
        card: cardOf(['> 07:40 Ben: Schule / Turnbeutel mitnehmen', '19:00 Elternabend'], until: DateTime(2028)),
        events: [event('Elternabend in der Aula mit allen Klassen des Jahrgangs', at(19)), event('Schwimmen', at(40))],
      );
  DayScene? sceneOn(WidgetTester tester) => containerOf(tester).read(daySceneProvider);

  Future<void> hang(WidgetTester tester, DateTime start, {FakeBackend? backend, Map<String, dynamic>? config, bool Function()? isSure, bool moves = true}) async {
    if (find.byType(FlexGrid).evaluate().isNotEmpty) await takeDown(tester); // the next mirror is a new one
    await pumpMirror(
      tester,
      backend ?? family(),
      config: config ?? withTimes(hallMirror()),
      size: portrait,
      clock: clockFrom(tester, start),
      weather: weatherOf('cloudy'),
      moves: moves,
      overrides: [clockIsSure(isSure ?? () => true), haProvider.overrideWith((ref) => FamilyHome())],
    );
  }

  Future<void> pass(WidgetTester tester, Duration time) async {
    for (var passed = Duration.zero; passed < time; passed += const Duration(seconds: 1)) {
      await tester.pump(const Duration(seconds: 1));
    }
    await tester.pump(briefFade); // what goes at the last moment is gone too
    await tester.pump();
  }

  group('the examples of the contract:', () {
    for (final example in jsonDecode(File('../backend/test/fixtures/contract/scenes.json').readAsStringSync()) as List) {
      final {'name': String name, 'time': String time, 'starts': Map starts, 'scene': String scene} = example as Map<String, dynamic>;
      test(name, () {
        final wall = DateTime.parse('2026-03-18T$time:30'), held = example['now'] as Map?, minutes = held?['minutesLeft'] as int?;
        final times = dayTimesOf({
          'scenes': {
            'enabled': true, 'starts': starts, 'nightLight': 50, //
            'now': held == null ? null : {'scene': held['scene'], 'until': minutes == null ? null : wall.add(Duration(minutes: minutes)).toUtc().toIso8601String()},
          },
          if (example['isTriedOut'] == true) 'festive': {'tryOut': {'mode': 'christmas', 'until': wall.add(const Duration(minutes: 1)).toUtc().toIso8601String()}},
        })!;
        expect(times.at(wall, isClockSure: example['isClockSure'] != false, isCelebrated: example['isCelebrated'] == true).name, scene);
      });
    }
  });

  test('switched off, or from a file from before, there are none', () {
    expect(dayTimesOf(null), isNull);
    expect(dayTimesOf({}), isNull);
    expect(dayTimesOf({'scenes': null}), isNull);
    expect(dayTimesOf({'scenes': {'enabled': false, 'starts': {'morning': '05:00', 'day': '11:00', 'night': '21:30'}, 'nightLight': 50}}), isNull);
  });

  test('what cannot be read in a file that somebody has edited is as usual', () {
    final usual = dayTimesOf({'scenes': {'enabled': true}})!;
    expect((usual.morning, usual.day, usual.night, usual.light), (5 * 60, 11 * 60, 21 * 60 + 30, 0.5));
    expect(dayTimesOf({'scenes': {'enabled': true, 'starts': {'morning': 5, 'day': 'noon', 'night': null}, 'nightLight': 'dark', 'now': 7}}), usual);
    expect(dayTimesOf({'scenes': {'enabled': true, 'nightLight': 0}})!.light, 0.3, reason: 'never quite black');
    final broken = dayTimesOf({'scenes': {'enabled': true, 'now': {'scene': 'night', 'until': 'soon'}}})!;
    expect(broken.at(at(12), isClockSure: true, isCelebrated: false), DayScene.day);
  });

  testMirror('in the morning, by day and at night it shows what the morning, the day and the night need', (tester) async {
    await hang(tester, at(4, 59, 40));
    bool isThere(Type tile) => find.byType(tile).evaluate().isNotEmpty;
    List<bool> seen() => [for (final tile in const [ClockModule, DailyBriefModule, WeatherModule, TravelTimeModule, HomeAssistantModule, CalendarModule]) isThere(tile)];
    expect(seen(), [true, true, false, false, false, false]);
    final clock = tester.getRect(find.byType(ClockModule)), brief = tester.getRect(find.byType(DailyBriefModule));

    await pass(tester, const Duration(seconds: 40));
    expect(sceneOn(tester), DayScene.morning);
    expect(seen(), [true, true, true, true, false, false]);
    final weather = tester.getRect(find.byType(WeatherModule));

    await hang(tester, at(10, 59, 40));
    await pass(tester, const Duration(seconds: 40));
    expect(sceneOn(tester), DayScene.day);
    expect(seen(), [true, true, true, false, true, true], reason: 'one of the two slides');
    expect([for (final tile in [ClockModule, DailyBriefModule, WeatherModule]) tester.getRect(find.byType(tile))], [clock, brief, weather], reason: 'no tile has moved');

    await hang(tester, at(21, 29, 40));
    expect(seen(), [true, true, true, false, true, true]);
    await pass(tester, const Duration(seconds: 40));
    expect(sceneOn(tester), DayScene.night);
    expect(seen(), [true, true, false, false, false, false]);
    expect([for (final tile in [ClockModule, DailyBriefModule]) tester.getRect(find.byType(tile))], [clock, brief]);
  });

  testMirror('a tile that goes fades out as it was, and then it is gone with its timers', (tester) async {
    final backend = CountingFamily(card: family().card, events: family().events);
    await hang(tester, at(21, 29, 55), backend: backend, config: withTimes(hallMirror(), seen: {'home_assistant': {DayScene.day, DayScene.night}}));
    double opacityOf(Type tile) => tester.widget<FadeTransition>(find.descendant(of: find.ancestor(of: find.byType(tile), matching: find.byType(AnimatedOpacity)).last, matching: find.byType(FadeTransition)).first).opacity.value;
    for (var second = 0; second < 20 && sceneOn(tester) != DayScene.night; second++) {
      await tester.pump(const Duration(seconds: 1));
    }
    await tester.pump();
    await tester.pump(briefFade * 0.5);
    expect(opacityOf(CalendarModule), inExclusiveRange(0.2, 0.8));
    await tester.pump(briefFade * 0.6);
    await tester.pump();
    expect(find.byType(CalendarModule), findsNothing);
    expect(find.byType(HomeAssistantModule), findsOneWidget, reason: 'the one page that is seen at night');

    final asked = backend.askedForEvents;
    expect(asked, greaterThan(0));
    await pass(tester, const Duration(minutes: 40));
    expect(backend.askedForEvents, asked, reason: 'nobody needs the events now');
    expect(tester.takeException(), isNull);
  });

  testMirror('a change is short: after half a second no picture comes any more', (tester) async {
    final config = withTimes(mirrorOf(4, 8, [('clock', 0, 0, 4, 1), ('calendar', 0, 5, 4, 3)]));
    await hang(tester, at(21, 29, 50), config: config, backend: FakeBackend(card: {'lines': []}));
    expect(await countPictures(tester, const Duration(seconds: 20)), lessThan(40));
    expect(sceneOn(tester), DayScene.night);
    expect(await countPictures(tester, const Duration(seconds: 20)), lessThanOrEqualTo(2));
  });

  group('at night', () {
    final everything = [
      {'type': 'clock', 'x': 0, 'y': 0, 'w': 24, 'h': 4, 'align': 'center', 'config': {'showSeconds': true}},
      {'type': 'weather', 'x': 0, 'y': 4, 'w': 24, 'h': 8, 'config': {'displayName': 'Musterstadt'}},
      {
        'type': 'module_rotator', 'x': 0, 'y': 12, 'w': 24, 'h': 5, //
        'config': {
          'rotationSeconds': 5,
          'modules': [
            {'type': 'travel_time'},
            {'type': 'clock', 'config': {'showSeconds': true}},
          ],
        },
      },
      {'type': 'daily_brief', 'x': 0, 'y': 17, 'w': 24, 'h': 7},
      {'type': 'calendar', 'x': 0, 'y': 24, 'w': 12, 'h': 10, 'config': {'viewMode': 'list', 'maxItems': 5}},
      {'type': 'hours_ahead', 'x': 12, 'y': 24, 'w': 12, 'h': 8},
      {'type': 'bins', 'x': 0, 'y': 34, 'w': 12, 'h': 6},
      {...departuresPart(12, 8, walkMinutes: 6), 'x': 12, 'y': 34},
      {...housePart(12, 6, quietHouse().keys), 'y': 42},
    ];
    final types = {for (final part in everything) part['type'] as String, 'travel_time'};

    Future<void> hangEverything(WidgetTester tester, DateTime start, {FakeHome? home, Set<String> except = const {}}) {
      final board = boardOf(start, [for (var minutes = 2; minutes < 90; minutes += 7) leaves(start.add(Duration(minutes: minutes)), '6', 'Rablinghausen / Lankenauer Höft', late: 0)]);
      final backend = BoardBackend((_) => board, card: family().card, bins: [{'day': '2026-03-19', 'name': 'Papier', 'color': '#60a5fa'}], events: [
        for (final (index, title) in ['Elternabend in der Aula mit allen Klassen des Jahrgangs', 'Mitgliederversammlung des Kleingartenvereins Am Deich'].indexed) event(title, at(23 + 20 * index)),
      ]);
      final config = {'system': {'displayLocale': 'de'}, 'gridLayout': {'columns': 24, 'rows': 48, 'gap': 8, 'modules': [for (final part in everything) if (!except.contains(part['type'])) part]}};
      return pumpMirror(tester, backend, config: withTimes(config, seen: {for (final type in types) type: always}), size: portrait, clock: clockFrom(tester, start), weather: weatherOf('storm'),
          overrides: [clockIsSure(() => true), haSocketProvider.overrideWithValue((home ?? FakeHome(quietHouse())).open)]);
    }

    Future<List<int>> picturesOf(WidgetTester tester, int minutes) async {
      await countPictures(tester, const Duration(seconds: 5)); // what fades in at the start
      return [for (var minute = 0; minute < minutes; minute++) await countPictures(tester, const Duration(minutes: 1), refresh: const Duration(milliseconds: 100))];
    }

    testMirror('at most two pictures come in a minute, whatever somebody has switched on for it', (tester) async {
      await hangEverything(tester, at(22, 10, 5), except: {'departures'});
      expect(sceneOn(tester), DayScene.night);
      expect(find.byType(WeatherModule), findsOneWidget);
      expect(find.byType(CalendarModule), findsOneWidget);
      expect(await picturesOf(tester, 10), everyElement(lessThanOrEqualTo(2)));
      expect(containerOf(tester).read(slowClockProvider).isRunning, isFalse);
      expect(find.byType(TravelTimeModule), findsOneWidget, reason: 'the slides do not turn');
      expect(find.textContaining(RegExp(r'\d\d:\d\d:\d\d')), findsNothing, reason: 'no seconds');
      closeHouse(tester);
    });

    testMirror('departures ask for news every five minutes, and that is one more picture', (tester) async {
      await hangEverything(tester, at(22, 10, 5));
      final pictures = await picturesOf(tester, 10);
      expect(pictures, everyElement(lessThanOrEqualTo(3)));
      expect(pictures.reduce((a, b) => a + b), lessThanOrEqualTo(22));
      closeHouse(tester);
    });

    testMirror('a house in which something changes all the time draws nothing while its tiles are not seen', (tester) async {
      final home = FakeHome({...quietHouse(), 'sensor.power': thingOf('100')});
      await hangEverything(tester, at(22, 10, 5), home: home, except: {'departures', 'house_check'});
      final timer = Timer.periodic(const Duration(seconds: 2), (timer) => home.change('sensor.power', '${timer.tick}'));
      expect(await picturesOf(tester, 3), everyElement(lessThanOrEqualTo(2)));
      timer.cancel();
      closeHouse(tester);
    });

    testMirror('it goes on in the morning', (tester) async {
      await hangEverything(tester, at(4, 59, 45));
      expect(await countPictures(tester, const Duration(seconds: 10)), lessThanOrEqualTo(3));
      await countPictures(tester, const Duration(seconds: 30));
      expect(sceneOn(tester), DayScene.morning);
      expect(containerOf(tester).read(slowClockProvider).isRunning, isTrue);
      expect(await countPictures(tester, const Duration(seconds: 10)), greaterThan(40));
      expect(find.textContaining(RegExp(r'\d\d:\d\d:\d\d')), findsWidgets);
      closeHouse(tester);
    });

    testMirror('it is dark, without a frame, and as dark as somebody has chosen', (tester) async {
      Future<int> brightest(Map<String, dynamic> config, DateTime now) async {
        await hang(tester, now, config: config, backend: FakeBackend(card: {'lines': []}));
        final image = pictureOfGlass(tester);
        final bytes = (await tester.runAsync(() => image.toByteData()))!.buffer.asUint8List();
        image.dispose();
        var most = 0;
        for (var i = 0; i < bytes.length; i += 4) {
          if (bytes[i] > most) most = bytes[i];
        }
        return most;
      }

      Map<String, dynamic> only(String type, {int light = 50}) => withTimes(mirrorOf(1, 1, [(type, 0, 0, 1, 1)]), light: light, seen: {'calendar': always});
      expect(await brightest(only('clock'), at(12)), 255);
      expect(await brightest(only('clock', light: 70), at(22)), closeTo(178, 2));
      expect(await brightest(only('clock'), at(22)), closeTo(128, 2));
      expect(await brightest(only('clock', light: 30), at(22)), closeTo(77, 2));
      expect(await brightest(only('bins'), at(12)), greaterThan(10), reason: 'by day it has a frame');
      expect(await brightest(only('bins'), at(22)), 0, reason: 'a picture without any light');
    });
  });

  group('celebrations:', () {
    bool isFestive(WidgetTester tester) => [FestiveBackground, FestiveForeground, BirthdayLayer].any((layer) => find.byType(layer).evaluate().isNotEmpty);

    testMirror('on Christmas Eve it stays bright until midnight, and then nothing festive is there', (tester) async {
      await hang(tester, DateTime(2026, 12, 24, 21, 45), moves: false);
      expect(sceneOn(tester), DayScene.day);
      expect(find.byType(CalendarModule), findsOneWidget);
      expect(containerOf(tester).read(roomNeedsProvider)?.scene, isTrue);
      await hang(tester, DateTime(2026, 12, 24, 23, 59, 50), moves: false);
      await pass(tester, const Duration(seconds: 20));
      expect((sceneOn(tester), isFestive(tester)), (DayScene.night, false));
      expect(containerOf(tester).read(roomNeedsProvider), isNull);
      await hang(tester, DateTime(2026, 12, 25, 0, 30));
      expect((sceneOn(tester), isFestive(tester)), (DayScene.night, false));
      expect(containerOf(tester).read(slowClockProvider).isRunning, isFalse, reason: 'no snow at night');
      await hang(tester, DateTime(2026, 12, 28, 21, 45));
      expect(sceneOn(tester), DayScene.night, reason: 'Christmas is over');
    });

    testMirror('on a birthday too, and the evening before is an ordinary one', (tester) async {
      await hang(tester, DateTime(2027, 3, 14, 21, 45), backend: partyBackend(), moves: false);
      await pass(tester, const Duration(seconds: 11)); // the birthdays come with the first answer
      expect((sceneOn(tester), isFestive(tester)), (DayScene.day, true));
      await hang(tester, DateTime(2027, 3, 13, 21, 45), backend: partyBackend(), moves: false);
      await pass(tester, const Duration(seconds: 11));
      expect((sceneOn(tester), isFestive(tester)), (DayScene.night, false));
    });

    testMirror('when birthdays are switched off, the night begins on time', (tester) async {
      await hang(tester, DateTime(2027, 3, 14, 21, 45), backend: partyBackend(), config: withTimes(hallMirror(), festive: {'birthday': {'enabled': false}}));
      await pass(tester, const Duration(seconds: 11));
      expect(sceneOn(tester), DayScene.night);
    });

    for (final (what, now) in [('at night', null), ('while somebody shows the night', {'scene': 'night', 'until': null})]) {
      testMirror('trying one out $what lifts it for its two minutes', (tester) async {
        final start = at(what == 'at night' ? 22 : 12);
        final tryOut = {'mode': 'christmas', 'look': 'village', 'until': start.add(tryOutTime).toUtc().toIso8601String()};
        await hang(tester, start, config: withTimes(hallMirror(), now: now, festive: {'tryOut': tryOut}), moves: false);
        expect((sceneOn(tester), isFestive(tester)), (DayScene.day, true));
        await pass(tester, const Duration(seconds: 135));
        expect((sceneOn(tester), isFestive(tester)), (DayScene.night, false));
      });
    }

    testMirror('a decoration in the morning leaves the tiles out that are not seen', (tester) async {
      await hang(tester, DateTime(2027, 3, 14, 7), backend: partyBackend(), moves: false);
      await pass(tester, const Duration(seconds: 11));
      expect((sceneOn(tester), isFestive(tester)), (DayScene.morning, true));
      final calendar = tester.getRect(find.descendant(of: find.byType(FlexGrid), matching: find.byType(Positioned)).last);
      expect(find.byType(CalendarModule), findsNothing);
      expect((await drawn(tester)).within(calendar.inflate(20)), isNull, reason: 'it would hang around the tile');
    });
  });

  testMirror('until the clock is sure it shows everything, and then the time that it is', (tester) async {
    var isSure = false;
    await hang(tester, at(23, 10), isSure: () => isSure); // yesterday's time, in the morning
    await pass(tester, const Duration(seconds: 30));
    expect(sceneOn(tester), DayScene.day);
    isSure = true;
    await pass(tester, const Duration(seconds: 11));
    expect(sceneOn(tester), DayScene.night);
  });

  testMirror('one hour of night ends by itself, also without the backend', (tester) async {
    final start = at(14), until = start.add(heldTime).toUtc().toIso8601String();
    await hang(tester, start.add(const Duration(seconds: 2)), config: withTimes(hallMirror(), now: {'scene': 'night', 'until': until}), backend: FakeBackend());
    expect(sceneOn(tester), DayScene.night);
    for (var minute = 0; minute < 59; minute++) {
      await tester.pump(const Duration(minutes: 1));
      await tester.pump();
    }
    expect(sceneOn(tester), DayScene.night);
    await pass(tester, const Duration(seconds: 70));
    expect(sceneOn(tester), DayScene.day);
    expect(find.byType(CalendarModule), findsOneWidget);
  });

  testMirror('the button for one hour makes nothing load again', (tester) async {
    await hang(tester, at(12));
    final container = containerOf(tester), before = container.read(moduleConfigProvider);
    expect(before!.containsKey('scenes'), isFalse);
    expect(before.containsKey('gridLayout'), isTrue);
  });

  testMirror('every tile keeps its place in the grid at each time, as the picture on the page counts them', (tester) async {
    for (final hour in [7, 12, 22]) {
      await hang(tester, at(hour));
      var places = 0;
      void visit(Element element) => element.widget is Positioned ? places += 1 : element.visitChildren(visit);
      tester.element(find.byType(FlexGrid)).visitChildren(visit);
      expect(places, 5, reason: 'at $hour');
    }
  });

  testMirror('switched off the picture is the same as from a file that knows nothing of them', (tester) async {
    Future<List<int>> glass(Map<String, dynamic> config) async {
      await hang(tester, at(22), config: config);
      final image = pictureOfGlass(tester);
      final bytes = (await tester.runAsync(() => image.toByteData()))!.buffer.asUint8List();
      image.dispose();
      expect(sceneOn(tester), isNull);
      return bytes;
    }

    final off = withTimes(hallMirror());
    expect(await glass({...off, 'scenes': {...off['scenes'] as Map, 'enabled': false}}), await glass(hallMirror()));
  });

  for (final (name, hour) in [('morning', 7), ('day', 12), ('night', 22)]) {
    testMirror('times_$name', (tester) async {
      await hang(tester, at(hour), moves: false);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/times_$name.png'));
    }, skip: !drawsTheSame);
  }
}
