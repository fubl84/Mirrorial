import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/festive.dart';
import 'package:mirrorial_display/festive/look.dart';
import 'package:mirrorial_display/festive/room.dart';
import 'package:mirrorial_display/layout/layout_helpers.dart';
import 'package:mirrorial_display/main.dart';
import 'package:mirrorial_display/services/config_service.dart';
import 'package:mirrorial_display/services/slow_clock.dart';
import 'package:mirrorial_display/widgets/modules/clock_module.dart';

import 'support/display.dart';

const portrait = Size(1080, 1920);
const landscape = Size(1920, 1080);

/// Counts what the mirror asks a look for.
class CountingLook {
  int made = 0, disposed = 0, prepared = 0, painted = 0;

  late final Override override = christmasLookProvider.overrideWith((ref) {
    made += 1;
    final look = ChristmasLook(
      lights: (canvas, size, seconds) {},
      snow: (canvas, size, seconds) => painted += 1,
      prepareScene: (size) => prepared += 1,
      scene: (canvas, size, seconds) {},
      dispose: () => disposed += 1,
    );
    ref.onDispose(look.dispose);
    return look;
  });
}

void main() {
  setUpAll(prepareDisplay);

  final eve = DateTime(2026, 12, 24, 15);
  final events = [
    for (final (title, day, hour) in [('Krippenspiel', 24, 16), ('Bescherung', 24, 18), ('Essen bei Oma Rosi', 25, 12), ('Besuch von Tante Hilde', 26, 11), ('Kino', 27, 20), ('Turnen', 29, 17)])
      {'id': title, 'title': title, 'start': DateTime(2026, 12, day, hour).toIso8601String(), 'end': DateTime(2026, 12, day, hour + 1).toIso8601String(), 'isAllDay': false},
  ];
  FakeBackend backend() => FakeBackend(
        card: cardOf(['> 16:00 Krippenspiel / Los um 15:40 · Schaffell mitnehmen', '18:00 Bescherung', '~ Schneefall am Abend'], until: DateTime(2027)),
        events: events,
      );

  Map<String, dynamic> mirrorOf(int columns, int rows, List<(String, int, int, int, int)> modules, {num gap = 16}) => {
        'system': {'displayLocale': 'de'},
        'gridLayout': {
          'columns': columns,
          'rows': rows,
          'gap': gap,
          'modules': [
            for (final (type, x, y, w, h) in modules) {'type': type, 'x': x, 'y': y, 'w': w, 'h': h},
          ],
        },
      };

  final layouts = <String, (Map<String, dynamic>, Size)>{
    'the hall': (hallMirror(), portrait),
    'the calendar in one corner': (mirrorOf(4, 8, [('clock', 0, 0, 2, 2), ('weather', 2, 0, 2, 2), ('daily_brief', 0, 2, 4, 3), ('calendar', 0, 5, 2, 3)]), portrait),
    'the clock at the bottom': (mirrorOf(4, 8, [('weather', 0, 0, 4, 2), ('calendar', 0, 2, 4, 5), ('clock', 0, 7, 4, 1)]), portrait),
    'no clock': (mirrorOf(4, 8, [('daily_brief', 0, 0, 4, 3), ('calendar', 0, 3, 4, 5)]), portrait),
    'the clock beside a tall calendar': (mirrorOf(4, 8, [('calendar', 0, 0, 2, 8), ('weather', 2, 0, 2, 2), ('clock', 2, 3, 2, 2)]), portrait),
    'only a calendar over everything': (mirrorOf(1, 1, [('calendar', 0, 0, 1, 1)]), portrait),
    'no gaps': (mirrorOf(4, 8, [('clock', 0, 0, 4, 1), ('daily_brief', 0, 1, 4, 3), ('calendar', 0, 4, 4, 4)], gap: 0), portrait),
    'landscape': (mirrorOf(6, 4, [('clock', 0, 0, 2, 1), ('weather', 2, 0, 4, 2), ('daily_brief', 0, 1, 2, 2), ('calendar', 0, 3, 6, 1)]), landscape),
    'landscape, fine grid': (mirrorOf(48, 24, [('clock', 0, 0, 20, 5), ('weather', 20, 0, 28, 12), ('daily_brief', 0, 5, 20, 10), ('calendar', 0, 15, 48, 9)]), landscape),
  };

  group('no light and no hill covers a word:', () {
    for (final MapEntry(key: name, value: (config, size)) in layouts.entries) {
      testMirror(name, (tester) async {
        await pumpMirror(tester, backend(), config: config, size: size, clock: clockFrom(tester, eve), weather: weatherOf('cloudy'));
        final room = ChristmasRoom.of(gridFor(config, size), size);
        expect(room.scene, Rect.fromLTRB(0, size.height * 7 / 8, size.width, size.height));
        expect(room.lights.width, size.width);

        final words = find.descendant(of: find.byType(Mirror), matching: find.byType(RichText));
        expect(words, findsWidgets);
        for (final word in words.evaluate()) {
          final box = word.renderObject! as RenderBox;
          final place = MatrixUtils.transformRect(box.getTransformTo(null), Offset.zero & box.size);
          final text = (word.widget as RichText).text.toPlainText();
          expect(place.overlaps(room.scene), isFalse, reason: '"$text" at $place is in the scene ${room.scene}');
          expect(place.overlaps(room.lights), isFalse, reason: '"$text" at $place is in the lights ${room.lights}');
        }
      });
    }
  });

  group('the room', () {
    ChristmasRoom roomOf(String layout) => ChristmasRoom.of(gridFor(layouts[layout]!.$1, layouts[layout]!.$2), layouts[layout]!.$2);
    List<Rect> everyday(String layout) => gridPlaces(gridFor(layouts[layout]!.$1, layouts[layout]!.$2), layouts[layout]!.$2);

    test('in the hall only the calendar gets shorter, and it keeps enough for its days', () {
      final room = roomOf('the hall');
      final before = everyday('the hall');
      expect(room.modules.sublist(0, 4), before.sublist(0, 4));
      expect(room.modules.last.top, before.last.top);
      expect(room.modules.last.bottom, room.scene.top - 16);
      expect(room.modules.last.height, greaterThan(240 + modulePadding * 2), reason: 'below that the calendar shows a list and no days');
      expect(room.lights.top, 0);
      expect(room.insets.sublist(1), everyElement(0), reason: 'only the clock is below the lights');
    });

    test('when a module at the bottom would become too small all of them move together', () {
      final room = roomOf('the clock at the bottom');
      final before = everyday('the clock at the bottom');
      expect(room.modules.last.height, greaterThan(before.last.height * 0.8));
      expect(room.modules.last.bottom, lessThanOrEqualTo(room.scene.top - 15.9));
      expect(room.lights.top, closeTo(room.modules.last.top - 16, 0.1), reason: 'the lights are at the clock, wherever it is');
    });

    test('the lights hang at the top when there is no clock and when they would cut through a module', () {
      expect(roomOf('no clock').lights.top, 0);
      expect(roomOf('the clock beside a tall calendar').lights.top, 0);
    });
  });

  testMirror('on the other days there is no layer, no picture and no clock that ticks', (tester) async {
    final look = CountingLook();
    final config = mirrorOf(4, 8, [('clock', 0, 0, 4, 1), ('calendar', 0, 5, 4, 3)]);
    await pumpMirror(tester, backend(), config: config, size: portrait, clock: clockFrom(tester, DateTime(2026, 7, 14, 9)), overrides: [look.override]);
    final container = tester.widget<UncontrolledProviderScope>(find.byType(UncontrolledProviderScope)).container;
    expect(tester.getSize(find.byType(FestiveBackground)), Size.zero);
    expect(tester.getSize(find.byType(FestiveForeground)), Size.zero);
    expect(container.read(slowClockProvider).isRunning, isFalse);
    expect(look.made, 0);
    expect(tester.getRect(find.byType(ClockModule)).top, 16 + 1 + modulePadding, reason: 'the gap, the frame and the space inside, as ever');
  });

  testMirror('at Christmas it draws fifteen pictures a second and prepares the scene once', (tester) async {
    final look = CountingLook();
    await pumpMirror(tester, backend(), config: hallMirror(), size: portrait, clock: clockFrom(tester, eve), weather: weatherOf('cloudy'), overrides: [look.override]);
    await countPictures(tester, const Duration(seconds: 3));
    look.painted = 0;
    final pictures = await countPictures(tester, const Duration(seconds: 60));
    expect(look.painted / 60, closeTo(15, 0.5));
    expect(pictures / 60, lessThan(25), reason: 'the snow, the weather and the pages share their pictures');
    expect([look.made, look.prepared, look.disposed], [1, 1, 0]);
  });

  testMirror('it comes and goes at midnight, and gives everything back', (tester) async {
    final look = CountingLook();
    var now = clockFrom(tester, DateTime(2026, 12, 22, 23, 59, 30));
    await pumpMirror(tester, backend(), config: hallMirror(), size: portrait, clock: () => now(), weather: weatherOf('cloudy'), overrides: [look.override]);
    final clock = tester.state(find.byType(ClockModule));
    await tester.pump(const Duration(seconds: 25));
    expect(look.made, 0);
    await tester.pump(const Duration(seconds: 10));
    await tester.pump(const Duration(seconds: 1));
    expect(look.made, 1);
    expect(look.painted, greaterThan(0));

    now = clockFrom(tester, DateTime(2026, 12, 27, 23, 59, 30));
    await tester.pump(const Duration(minutes: 1)); // the board looks again with the next answer
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));
    expect(look.disposed, 1);
    expect(tester.getSize(find.byType(FestiveBackground)), Size.zero);
    expect(tester.state(find.byType(ClockModule)), same(clock), reason: 'the modules go on, they do not start again');
  });

  testMirror('a mirror that hangs on its side has everything in its place', (tester) async {
    final config = {
      ...hallMirror(),
      'system': {'displayLocale': 'de', 'rotation': 90},
    };
    await pumpMirror(tester, backend(), config: config, size: landscape, clock: clockFrom(tester, eve), weather: weatherOf('cloudy'), asApp: true);
    expect(tester.getSize(find.byType(FestiveForeground)), portrait);
  });

  group('"Show it now"', () {
    testWidgets('reaches the mirror at once, every time the settings file is replaced', (tester) async {
      await tester.runAsync(() async {
        final folder = Directory.systemTemp.createTempSync('mirrorial-config-');
        addTearDown(() => folder.deleteSync(recursive: true));
        final file = File('${folder.path}/config.json')..writeAsStringSync('{}');
        final seen = <String>[];
        final watching = ConfigService(file.path).watchConfig().listen((config) => seen.add(jsonEncode(config)));
        await Future<void>.delayed(const Duration(milliseconds: 500));
        for (var time = 1; time <= 3; time++) {
          // As backend/src/runtime/atomicWrite.js does it.
          final text = '{"time":$time}';
          File('${folder.path}/.config.json.tmp')
            ..writeAsStringSync(text)
            ..renameSync(file.path);
          final waited = Stopwatch()..start();
          while (!seen.contains(text) && waited.elapsed < const Duration(seconds: 5)) {
            await Future<void>.delayed(const Duration(milliseconds: 20));
          }
          expect(seen, contains(text));
          expect(waited.elapsed, lessThan(const Duration(seconds: 2)));
        }
        unawaited(watching.cancel()); // it ends with the folder
      });
    });

    test('does not make the weather and Home Assistant start again', () async {
      final config = StreamController<Map<String, dynamic>>();
      final container = ProviderContainer(overrides: [configStreamProvider.overrideWith((ref) => config.stream)]);
      addTearDown(container.dispose);
      var changes = 0;
      container.listen(moduleConfigProvider, (_, __) => changes += 1);
      Future<void> save(Map<String, dynamic> settings) async {
        config.add(jsonDecode(jsonEncode(settings)) as Map<String, dynamic>);
        await pumpEventQueue();
      }

      await save(hallMirror());
      expect(changes, 1);
      await save(hallMirror(festive: {'tryOut': {'mode': 'christmas', 'until': '2026-12-06T12:02:00.000Z'}}));
      expect(changes, 1);
      await save({...hallMirror(), 'theme': {'accentColor': '#B58EC7'}});
      expect(changes, 2);
    });
  });
}
