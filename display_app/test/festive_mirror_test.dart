import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/festive.dart';
import 'package:mirrorial_display/festive/look.dart';
import 'package:mirrorial_display/festive/room.dart';
import 'package:mirrorial_display/festive/season.dart';
import 'package:mirrorial_display/festive/tree_glow.dart';
import 'package:mirrorial_display/layout/layout_helpers.dart';
import 'package:mirrorial_display/main.dart';
import 'package:mirrorial_display/services/config_service.dart';
import 'package:mirrorial_display/services/slow_clock.dart';
import 'package:mirrorial_display/widgets/modules/clock_module.dart';

import 'support/display.dart';

const portrait = Size(1080, 1920);
const landscape = Size(1920, 1080);

/// Shows which layer is in front of which, and counts what the mirror asks a look for.
class PlainLook implements ChristmasLook {
  static const landscape = Color(0xFF0000FF), snow = Color(0xFF00FF00), lights = Color(0xFFFF0000);

  int made = 0, disposed = 0, painted = 0;
  List<Rect> words = const [];
  TreeGlow? tree;
  (String, double)? greeting;

  late final Override plugIn = christmasLookProvider.overrideWith((ref) {
    made += 1;
    ref.onDispose(dispose);
    return this;
  });

  void _fill(Canvas canvas, Rect place, Color color, double shown) => canvas.drawRect(place, Paint()..color = color.withValues(alpha: shown));

  @override
  void paintScene(Canvas canvas, Size size, double seconds, {double shown = 1, TreeGlow tree = TreeGlow.lit}) {
    this.tree = tree;
    _fill(canvas, Offset.zero & size, landscape, shown);
  }

  /// One flake over the left half of the mirror.
  @override
  void paintSnow(Canvas canvas, Size size, double seconds, {double shown = 1, List<Rect> words = const []}) {
    painted += 1;
    this.words = words;
    _fill(canvas, Offset.zero & Size(size.width / 2, size.height), snow, shown);
  }

  @override
  void paintGreeting(Canvas canvas, Size size, double seconds, String text, {double shown = 1, double written = 1}) =>
      greeting = (text, shown * written);

  @override
  void paintLights(Canvas canvas, Size size, double seconds, {double shown = 1}) => _fill(canvas, Offset.zero & size, lights, shown);

  @override
  void dispose() => disposed += 1;
}

/// The colours of the glass at some points.
Future<Map<Offset, Color>> colorsAt(WidgetTester tester, List<Offset> points) async {
  final image = pictureOfGlass(tester);
  final bytes = (await tester.runAsync(() => image.toByteData()))!;
  final width = image.width;
  image.dispose();
  return {
    for (final point in points)
      if (4 * (point.dy.toInt() * width + point.dx.toInt()) case final at) point: Color.fromARGB(255, bytes.getUint8(at), bytes.getUint8(at + 1), bytes.getUint8(at + 2)),
  };
}

/// Lets [time] pass, one picture after the other.
Future<void> watch(WidgetTester tester, Duration time) async {
  const step = Duration(milliseconds: 100);
  for (var passed = Duration.zero; passed < time; passed += step) {
    await tester.pump(step);
  }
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

  group('on Christmas Eve no light, no hill and no greeting covers a word:', () {
    for (final MapEntry(key: name, value: (config, size)) in layouts.entries) {
      testMirror(name, (tester) async {
        await pumpMirror(tester, backend(), config: config, size: size, clock: clockFrom(tester, eve), weather: weatherOf('cloudy'));
        final room = ChristmasRoom.of(gridFor(config, size), size, isEve: true);
        final greeting = room.greeting!;
        expect(greeting.width, greaterThan(size.shortestSide * 0.4), reason: 'it can be read');
        expect((Offset.zero & size).intersect(greeting), greeting);
        expect(greeting.overlaps(room.scene) || greeting.overlaps(room.lights), isFalse);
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
          expect(place.overlaps(greeting), isFalse, reason: '"$text" at $place is in the greeting $greeting');
        }
      });
    }
  });

  group('at the bottom every module gets lower and keeps its words inside its frame:', () {
    // What is on them on a busy day.
    final busy = backend()
      ..routes = [
        for (final (label, mode) in [('Zur Schule', 'car'), ('Zu Oma Rosi', 'public_transport'), ('Zum Chor', 'bike'), ('Zum Bahnhof', 'car')])
          {'id': label, 'label': label, 'mode': mode, 'status': 'live', 'durationMinutes': 24, 'trafficSeverity': 'orange', 'trafficDelayMinutes': 4, 'lineDetails': ['S1', 'U6']},
      ];
    final configs = <String, Map<String, dynamic>>{
      'clock': {},
      'weather': {},
      'daily_brief': {},
      'calendar': {'maxItems': 10},
      'home_assistant': {'entities': [for (final room in ['kueche', 'bad', 'flur']) {'entityId': 'sensor.$room', 'icon': 'auto', 'displayType': 'medium'}]},
      'travel_time': {'items': [{'id': 'schule'}]},
    };
    // Up to the calendar of the hall. Nothing is free, so on Christmas Eve the greeting takes some room, too.
    for (final MapEntry(key: type, value: settings) in configs.entries) {
      for (final (rows, day) in [for (final rows in [4, 5, 6, 7, 14]) for (final day in [23, 24]) (rows, day)]) {
        testMirror('$type, $rows rows, on $day December', (tester) async {
          final config = mirrorOf(24, 48, [('clock', 0, 0, 24, 4), ('daily_brief', 0, 4, 24, 44 - rows), (type, 0, 48 - rows, 24, rows)]);
          (config['gridLayout']['modules'] as List).last['config'] = settings;
          config['services'] = {'travel': {'refreshMinutes': 5}};
          await pumpMirror(tester, busy, config: config, size: portrait, clock: clockFrom(tester, DateTime(2026, 12, day, 12)), weather: weatherOf('cloudy'), overrides: [PlainLook().plugIn]);
          await tester.pump(const Duration(seconds: 1));
          final frame = ChristmasRoom.of(gridFor(config, portrait), portrait, isEve: day == 24).modules.last;
          final words = find.descendant(of: find.byWidgetPredicate((widget) => widget is Positioned && widget.top == frame.top), matching: find.byType(RichText));
          expect(words, findsWidgets);
          for (var i = 0; i < words.evaluate().length; i++) {
            final place = tester.getRect(words.at(i));
            expect(place.top >= frame.top && place.bottom <= frame.bottom, isTrue, reason: '"${tester.widget<RichText>(words.at(i)).text.toPlainText()}" at $place, the frame is $frame');
          }
        });
      }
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

    test('the greeting is in the free room of the hall and changes nothing else', () {
      final (config, size) = layouts['the hall']!;
      final everyDay = ChristmasRoom.of(gridFor(config, size), size), eve = ChristmasRoom.of(gridFor(config, size), size, isEve: true);
      final (brief, calendar) = (eve.modules[3], eve.modules[4]);
      expect(everyDay.greeting, isNull);
      expect(eve.modules, everyDay.modules);
      expect(eve.greeting!.top - brief.bottom, closeTo(calendar.top - eve.greeting!.bottom, 1), reason: 'in the middle');
      expect(eve.greeting!.width, greaterThan(800));
    });

    test('without a free room the modules make some above the landscape', () {
      final (config, size) = layouts['only a calendar over everything']!;
      final room = ChristmasRoom.of(gridFor(config, size), size, isEve: true);
      expect(room.greeting!.bottom, closeTo(room.scene.top, 0.01));
      expect(room.modules.single.bottom, lessThan(room.greeting!.top));
      expect(room.modules.single.height, greaterThan(size.height * 0.7));
    });

    test('the lights hang at the top when there is no clock and when they would cut through a module', () {
      expect(roomOf('no clock').lights.top, 0);
      expect(roomOf('the clock beside a tall calendar').lights.top, 0);
    });
  });

  testMirror('on the other days there is no layer, no picture and no clock that ticks', (tester) async {
    final look = PlainLook();
    final config = mirrorOf(4, 8, [('clock', 0, 0, 4, 1), ('calendar', 0, 5, 4, 3)]);
    await pumpMirror(tester, backend(), config: config, size: portrait, clock: clockFrom(tester, DateTime(2026, 7, 14, 9)), overrides: [look.plugIn]);
    final container = tester.widget<UncontrolledProviderScope>(find.byType(UncontrolledProviderScope)).container;
    expect(tester.getSize(find.byType(FestiveBackground)), Size.zero);
    expect(tester.getSize(find.byType(FestiveForeground)), Size.zero);
    expect(container.read(slowClockProvider).isRunning, isFalse);
    expect(look.made, 0);
    expect(tester.getRect(find.byType(ClockModule)).top, 16 + 1 + modulePadding, reason: 'the gap, the frame and the space inside, as ever');
  });

  testMirror('the snow falls in front of the landscape and behind the modules, and the lights hang in front of all', (tester) async {
    await pumpMirror(tester, backend(), config: hallMirror(), size: portrait, clock: clockFrom(tester, eve), weather: weatherOf('cloudy'), overrides: [PlainLook().plugIn]);
    await watch(tester, const Duration(seconds: 4));
    const hill = Offset(800, 1800), snowyHill = Offset(200, 1800), light = Offset(200, 30);
    // The white line in the middle of an upright digit of the time.
    final time = tester.getRect(find.descendant(of: find.byType(ClockModule), matching: find.byType(RichText)).at(2));
    final colors = await colorsAt(tester, [hill, snowyHill, light, for (var x = time.left; x < portrait.width / 2; x++) Offset(x, time.center.dy)]);
    expect(colors.remove(hill), PlainLook.landscape);
    expect(colors.remove(snowyHill), PlainLook.snow);
    expect(colors.remove(light), PlainLook.lights);
    expect(colors.values, contains(const Color(0xFFFFFFFF)));
  });

  testMirror('the snow knows where the words are, also after a page has turned', (tester) async {
    final look = PlainLook();
    final config = hallMirror();
    final pages = (config['gridLayout']['modules'] as List)[2]['config'] as Map;
    pages['modules'] = [{'type': 'daily_brief'}, {'type': 'weather'}];
    await pumpMirror(tester, backend(), config: config, size: portrait, clock: clockFrom(tester, eve), weather: weatherOf('cloudy'), overrides: [look.plugIn]);
    for (var page = 0; page < 3; page++) {
      await watch(tester, const Duration(seconds: 4));
      final texts = find.descendant(of: find.byType(Mirror), matching: find.byType(RichText));
      expect(texts.evaluate().length, greaterThan(10));
      for (var i = 0; i < texts.evaluate().length; i++) {
        final place = tester.getRect(texts.at(i));
        expect(look.words.any((word) => (word.center - place.center).distance < 8), isTrue, reason: '${tester.widget<RichText>(texts.at(i)).text.toPlainText()} at $place');
      }
      await watch(tester, const Duration(seconds: 6));
    }
  });

  for (final look in LookName.values) {
    testMirror('the pictures of the look ${look.name} are ready before anything is seen, then it fades in', (tester) async {
      var made = 0, alive = 0;
      ui.Image.onCreate = (_) => alive = ++made;
      ui.Image.onDispose = (_) => alive--;
      addTearDown(() => ui.Image.onCreate = ui.Image.onDispose = null);
      final config = mirrorOf(4, 8, [('clock', 0, 0, 4, 1)])..['festive'] = {'christmas': {'look': look.name}};
      tester.view.physicalSize = portrait;
      const tree = Offset(720, 1890); // the snow at the foot of the landscape
      Future<double> light() async => (await colorsAt(tester, const [tree]))[tree]!.computeLuminance();
      await pumpMirror(tester, backend(), config: config, size: portrait, clock: clockFrom(tester, DateTime(2026, 12, 25, 15)));
      final before = made;
      expect(before, greaterThan(0));
      expect(await light(), 0);
      final seen = <double>[];
      for (var i = 0; i < 40; i++) {
        await tester.pump(const Duration(milliseconds: 100));
        seen.add(await light());
      }
      expect(seen.first, 0);
      expect(seen.last, greaterThan(0.01));
      for (final (i, now) in seen.indexed.skip(1)) {
        expect(now - seen[i - 1], inInclusiveRange(-0.002, seen.last / 5), reason: 'it comes slowly, and does not go again');
      }
      expect(made - before, 41, reason: 'only the pictures that this test takes');
    });

    testMirror('nothing is prepared in the moment itself with the look ${look.name}', (tester) async {
      final config = mirrorOf(4, 8, [('clock', 0, 0, 4, 1)])..['festive'] = {'christmas': {'look': look.name}};
      await pumpMirror(tester, backend(), config: config, size: portrait, clock: clockFrom(tester, DateTime(2026, 12, 24, 17, 59, 50)));
      await watch(tester, const Duration(seconds: 5));
      var made = 0;
      ui.Image.onCreate = (_) => made += 1;
      addTearDown(() => ui.Image.onCreate = null);
      await watch(tester, const Duration(seconds: 30));
      expect(made, 0);
    });
  }

  testMirror('at Christmas it draws fifteen pictures a second', (tester) async {
    final look = PlainLook();
    await pumpMirror(tester, backend(), config: hallMirror(), size: portrait, clock: clockFrom(tester, eve), weather: weatherOf('cloudy'), overrides: [look.plugIn]);
    await countPictures(tester, const Duration(seconds: 3));
    look.painted = 0;
    final pictures = await countPictures(tester, const Duration(seconds: 60));
    expect(look.painted / 60, closeTo(15, 0.5));
    expect(pictures / 60, lessThan(25), reason: 'the snow, the weather and the pages share their pictures');
    expect([look.made, look.disposed], [1, 0]);
  });

  group('24 December', () {
    Future<PlainLook> hang(WidgetTester tester, DateTime start, {Map<String, dynamic> festive = const {}, String locale = 'de'}) async {
      final look = PlainLook();
      final config = {...hallMirror(festive: festive), 'system': {'displayLocale': locale}};
      await pumpMirror(tester, backend(), config: config, size: portrait, clock: clockFrom(tester, start), weather: weatherOf('cloudy'), overrides: [look.plugIn]);
      await watch(tester, const Duration(seconds: 4));
      return look;
    }

    testMirror('the tree is dark until six, then it lights up and the greeting is written', (tester) async {
      final look = await hang(tester, DateTime(2026, 12, 24, 17, 59, 50));
      expect(look.tree!.isDark, isTrue);
      expect(look.greeting, ('Frohe Weihnachten', 0));
      await watch(tester, const Duration(seconds: 8));
      expect([look.tree!.isDark, look.tree!.isLit], [false, false]);
      await watch(tester, const Duration(seconds: 20));
      expect(look.tree!.isLit, isTrue);
      expect(look.greeting, ('Frohe Weihnachten', 1));
      final greeting = ChristmasRoom.of(gridFor(hallMirror(), portrait), portrait, isEve: true).greeting;
      expect(look.words, contains(greeting), reason: 'the snow keeps away from it');
    });

    testMirror('a mirror that starts later shows the lit tree at once', (tester) async {
      final look = await hang(tester, DateTime(2026, 12, 24, 19, 10), locale: 'en');
      expect(look.tree!.isLit, isTrue);
      expect(look.greeting, ('Merry Christmas', 1));
      expect((await colorsAt(tester, const [Offset(800, 1800)])).values.single, PlainLook.landscape);
    });

    testMirror('the evening draws no more pictures than any other', (tester) async {
      final look = await hang(tester, DateTime(2026, 12, 24, 20));
      look.painted = 0;
      final pictures = await countPictures(tester, const Duration(seconds: 60));
      expect(look.painted / 60, closeTo(15, 0.5));
      expect(pictures / 60, lessThan(25));
    });

    testMirror('is a day like any other when it is not one of the days of Christmas', (tester) async {
      final look = await hang(tester, DateTime(2026, 12, 24, 17, 59, 50), festive: {'christmas': {'from': '12-25', 'to': '12-27'}});
      await watch(tester, const Duration(seconds: 20));
      expect([look.made, look.tree, look.greeting], [0, null, null]);
    });

    for (final start in [DateTime(2026, 12, 23, 9), DateTime(2026, 12, 25, 18, 0, 1)]) {
      testMirror('on ${start.day} December the tree is lit all day and nothing is written', (tester) async {
        final look = await hang(tester, start, festive: {'christmas': {'from': '12-01', 'to': '12-27'}});
        expect(look.tree!.isLit, isTrue);
        expect(look.greeting, isNull);
      });
    }

    testMirror('can be tried out on any day', (tester) async {
      final start = DateTime(2026, 7, 14, 12);
      final look = await hang(tester, start, festive: {
        'tryOut': {'mode': 'christmas_eve', 'until': start.add(tryOutTime).toUtc().toIso8601String()},
      });
      expect(look.tree!.isDark, isTrue);
      await watch(tester, const Duration(seconds: 30));
      expect(look.tree!.isLit, isTrue);
      expect(look.greeting, ('Frohe Weihnachten', 1));
      await watch(tester, const Duration(seconds: 100));
      expect(look.disposed, 1);
    });
  });

  testMirror('it comes and goes at midnight, and gives everything back', (tester) async {
    final look = PlainLook();
    var now = clockFrom(tester, DateTime(2026, 12, 22, 23, 59, 30));
    await pumpMirror(tester, backend(), config: hallMirror(), size: portrait, clock: () => now(), weather: weatherOf('cloudy'), overrides: [look.plugIn]);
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

  testMirror('no picture of a look stays behind, whatever is changed on Christmas Eve', (tester) async {
    final kept = <ui.Image>{};
    ui.Image.onCreate = kept.add;
    ui.Image.onDispose = kept.remove;
    addTearDown(() => ui.Image.onCreate = ui.Image.onDispose = null);
    var now = clockFrom(tester, DateTime(2026, 12, 24, 17, 59, 50));
    final settings = StreamController<Map<String, dynamic>>()..add(hallMirror());
    Future<int> keptWith(Map<String, dynamic> festive) async {
      settings.add(hallMirror(festive: festive));
      await watch(tester, const Duration(seconds: 5));
      return kept.length;
    }

    await pumpMirror(tester, backend(), config: hallMirror(), size: portrait, clock: () => now(), weather: weatherOf('cloudy'), overrides: [configStreamProvider.overrideWith((ref) => settings.stream)]);
    await watch(tester, const Duration(seconds: 30));
    final evening = kept.length;
    expect(evening, greaterThan(0));

    final day = {'christmas': {'look': 'village'}};
    final tryOut = {'tryOut': {'mode': 'christmas_eve', 'look': 'paper', 'until': now().add(tryOutTime).toUtc().toIso8601String()}};
    expect(await keptWith({...day, ...tryOut}), lessThanOrEqualTo(evening + 1), reason: 'the dark tree, and nothing of the other look');
    await watch(tester, tryOutTime);
    expect(kept.length, evening, reason: 'the evening goes on');
    for (final look in ['paper', 'village', 'paper', 'village']) {
      settings.add(hallMirror(festive: {'christmas': {'look': look}}));
      await tester.pump(const Duration(milliseconds: 40));
    }
    expect(await keptWith(day), evening);
    expect(await keptWith({'christmas': {'enabled': false}}), 0);
    expect(await keptWith(day), evening);
    expect(await keptWith({'christmas': {'from': '12-25', 'to': '12-27'}}), 0);
    expect(await keptWith(day), evening);

    now = clockFrom(tester, DateTime(2026, 12, 28, 0, 0, 1));
    await watch(tester, const Duration(minutes: 1));
    expect(kept, isEmpty);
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
