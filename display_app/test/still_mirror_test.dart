import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/services/ha_service.dart';
import 'package:mirrorial_display/widgets/modules/ha_module.dart';
import 'package:mirrorial_display/widgets/modules/travel_time_module.dart';

import 'support/air.dart';
import 'support/departures.dart';
import 'support/display.dart';
import 'support/home_assistant.dart';
import 'support/house.dart';
import 'support/notes.dart';

/// Each picture is the whole screen, and on a small board it costs the same whether one pixel changed or all of them. The
/// display once drew 60 a second all day: for the weather icon, for the dot of the pages and for every long title.
void main() {
  setUpAll(prepareDisplay);

  final summer = DateTime(2026, 7, 14, 9);
  const mirror = Size(1080, 1920);
  const longTitle = 'Elternabend in der Aula mit allen Klassen des Jahrgangs';

  Map<String, dynamic> event(String title, DateTime start) =>
      {'id': title, 'title': title, 'start': start.toIso8601String(), 'end': start.add(const Duration(hours: 1)).toIso8601String(), 'isAllDay': false};

  Future<void> hang(WidgetTester tester, {String? only, String weather = 'cloudy', DateTime? start}) async {
    final config = hallMirror();
    final grid = config['gridLayout'] as Map<String, dynamic>;
    grid['modules'] = [
      for (final module in grid['modules'] as List)
        if (only == null || module['type'] == only) module,
    ];
    final isNew = const ['bins', 'hours_ahead', 'departures', 'house_check', 'notes'].contains(only);
    if (isNew) {
      grid['modules'] = [
        switch (only) {
          'departures' => departuresPart(12, 8, walkMinutes: 6),
          'house_check' => housePart(12, 8, quietHouse().keys),
          _ => {'type': only, 'x': 0, 'y': 0, 'w': 12, 'h': 8},
        },
      ];
    }
    final board = boardOf(summer, [for (var minutes = 2; minutes < 90; minutes += 7) leaves(summer.add(Duration(minutes: minutes)), '6', 'Rablinghausen / Lankenauer Höft', late: 0)]);
    final backend = BoardBackend((_) => board, card: isNew ? {'lines': []} : null, bins: [{'day': '2026-07-15', 'name': 'Papier', 'color': '#60a5fa'}], events: [event(longTitle, DateTime(2026, 7, 14, 19)), event('Turnen', DateTime(2026, 7, 15, 17))]);
    backend.notes = [noteOf('a', 'Bin in 20 Minuten zu Hause ♥', sent: summer, until: summer.add(const Duration(hours: 2)), writesItself: true)];
    await pumpMirror(tester, backend, config: config, size: mirror, clock: clockFrom(tester, start ?? summer), weather: weatherOf(weather), overrides: [haSocketProvider.overrideWithValue(FakeHome({...quietHouse(), 'light.lamp_0': thingOf('on', name: 'Licht Flur')}).open)]);
  }

  Future<double> picturesPerSecond(WidgetTester tester) async {
    await countPictures(tester, const Duration(seconds: 3)); // what fades in at the start
    return await countPictures(tester, const Duration(seconds: 60)) / 60;
  }

  for (final (module, most) in [('clock', 0.1), ('daily_brief', 0.1), ('bins', 0.02), ('hours_ahead', 0.02), ('departures', 0.05), ('house_check', 0.02), ('notes', 0.02), ('weather', 5.1), ('module_rotator', 4.0), ('calendar', 10.0)]) {
    testMirror('$module alone needs at most $most pictures a second', (tester) async {
      await hang(tester, only: module);
      expect(await picturesPerSecond(tester), lessThanOrEqualTo(most));
      closeHouse(tester);
    });
  }

  testMirror('pollen, UV and air: new values that say the same draw nothing anew', (tester) async {
    final backend = AirBackend(airOf(everythingRaised));
    await hangAir(tester, backend);
    Widget line() => tester.widget(find.descendant(of: airTile, matching: find.byType(Column)).first);
    final before = line();
    backend.air = {...airOf(everythingRaised), 'at': april.add(const Duration(minutes: 10)).toUtc().toIso8601String()};
    await countPictures(tester, const Duration(minutes: 11), refresh: const Duration(seconds: 1));
    expect(backend.questions, hasLength(2));
    expect(line(), same(before));
    backend.air = airOf([raised('birch')]);
    await countPictures(tester, const Duration(minutes: 10), refresh: const Duration(seconds: 1));
    expect(line(), isNot(same(before)));
    expect(readAir(tester), ['Birkenpollen hoch']);
  });

  for (final weather in ['clear', 'partly_cloudy', 'cloudy', 'fog', 'rain', 'snow', 'storm']) {
    testMirror('the whole mirror needs a quarter of the pictures it once did, $weather', (tester) async {
      await hang(tester, weather: weather);
      expect(await picturesPerSecond(tester), lessThan(15));
    });
  }

  testMirror('the clock shows the next minute within a second', (tester) async {
    await hang(tester, only: 'clock', start: DateTime(2026, 7, 14, 9, 41, 58));
    expect(find.text('09:41'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 2500));
    expect(find.text('09:42'), findsOneWidget);
  });

  testMirror('the pages turn after their seconds', (tester) async {
    await hang(tester, only: 'module_rotator');
    expect(find.byType(HomeAssistantModule), findsOneWidget);
    await countPictures(tester, const Duration(seconds: 9));
    expect(find.byType(TravelTimeModule), findsNothing);
    await countPictures(tester, const Duration(seconds: 2));
    expect(find.byType(TravelTimeModule), findsOneWidget);
    expect(find.byType(HomeAssistantModule), findsNothing);
  });

  testMirror('a long title is shown to its end, goes back and rests', (tester) async {
    await hang(tester, only: 'calendar');
    final title = find.text(longTitle).first;
    final start = tester.getRect(title);
    final right = tester.getRect(find.ancestor(of: title, matching: find.byType(ClipRect)).first).right;
    expect(start.right, greaterThan(right));
    var furthest = start;
    var rested = 0;
    const looks = 80 * 5; // two rounds of a title as long as this one
    for (var i = 0; i < looks; i++) {
      await tester.pump(const Duration(milliseconds: 200));
      final now = tester.getRect(title);
      if (now.left < furthest.left) furthest = now;
      if (now == start) rested += 1;
    }
    expect(furthest.right, lessThanOrEqualTo(right));
    expect(rested, greaterThan(looks / 2), reason: 'it rests at least half of the time');
  });

  testMirror('a storm still flashes twice', (tester) async {
    await hang(tester, only: 'weather', weather: 'storm');
    final flashes = <double>[];
    for (var i = 0; i < 4 * 60; i++) {
      await tester.pump(const Duration(microseconds: 1000000 ~/ 60));
      final bolt = tester.widget<Opacity>(find.ancestor(of: find.byIcon(Icons.bolt_rounded).first, matching: find.byType(Opacity)).first).opacity;
      if (flashes.isEmpty || flashes.last != bolt) flashes.add(bolt);
    }
    expect(flashes.toSet(), hasLength(3), reason: 'dim, a short flash and a long one: $flashes');
  });
}
