import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/services/config_service.dart';
import 'package:mirrorial_display/services/ha_service.dart';
import 'package:mirrorial_display/widgets/modules/ha_module.dart';
import 'package:mirrorial_display/widgets/modules/ha_tile.dart';

import 'support/display.dart';
import 'support/home_assistant.dart';

/// The names of the tiles are those of an invented flat.
Map<String, Map<String, dynamic>> flat() => {
      'sensor.bedroom': _sensor('Climate Bedroom Temperature', '20.5', '°C'),
      'sensor.bath': _sensor('Climate Bath Humidity', '61', '%'),
      'sensor.power': _sensor('Power meter total', '1234.56', ' kWh'),
      'light.hall': _thing('Hall ceiling light', 'on'),
      'light.attic': _thing('Attic lamp', 'off'),
      'switch.coffee': _thing('Coffee machine', 'on'),
      'lock.door': _thing('Front door', 'locked'),
      'climate.living': {'state': 'heat', 'attributes': {'friendly_name': 'Living room', 'current_temperature': 21.5, 'temperature': 22}},
      'sensor.balcony': {'state': 'unavailable', 'attributes': {'friendly_name': 'Balcony sensor', 'unit_of_measurement': '°C'}},
    };

Map<String, dynamic> _thing(String name, String state) => {'state': state, 'attributes': {'friendly_name': name}};
Map<String, dynamic> _sensor(String name, String state, String unit) =>
    {'state': state, 'attributes': {'friendly_name': name, 'unit_of_measurement': unit}};

Map<String, dynamic> tile(String entityId, String size, {String? name, String? color}) =>
    {'entityId': entityId, 'displayType': size, 'name': name, 'color': color};

Map<String, dynamic> mirrorWith(List<Map<String, dynamic>> tiles, {String locale = 'en', int rows = 1}) => {
      'system': {'displayLocale': locale},
      'gridLayout': {
        'columns': 1,
        'rows': rows,
        'gap': 0,
        'modules': [
          {
            'type': 'home_assistant',
            'x': 0,
            'y': 0,
            'w': 1,
            'h': 1,
            'config': {'url': 'http://ha.example:8123', 'token': 'good-token', 'entityCards': tiles},
          },
        ],
      },
    };

void main() {
  setUpAll(prepareDisplay);

  final start = DateTime(2026, 3, 19, 7);

  void testTiles(String description, Future<void> Function(WidgetTester tester, FakeHome home, Future<void> Function(Map<String, dynamic> config, Size size) show) body, {bool? skip}) {
    testMirror(description, (tester) async {
      final home = FakeHome(flat());
      final clock = clockFrom(tester, start);
      final notifiers = <HANotifier>[];
      await body(tester, home, (config, size) => pumpMirror(
            tester,
            FakeBackend(),
            config: config,
            size: size,
            clock: clock,
            overrides: [
              haProvider.overrideWith((ref) {
                notifiers.add(HANotifier(open: home.open, now: clock)..use(readHASettings(config)));
                return notifiers.last;
              }),
            ],
          ));
      for (final notifier in notifiers) {
        notifier.use(null); // ends its timers
      }
    }, skip: skip);
  }

  /// The things on the mirror as somebody reads them: from left to right, from top to bottom.
  List<String> read(WidgetTester tester) {
    final tiles = find.byType(HATileView);
    final places = [
      for (final element in tiles.evaluate()) ((element.widget as HATileView).tile.entityId, tester.getTopLeft(find.byWidget(element.widget))),
    ]..sort((a, b) => a.$2.dy == b.$2.dy ? a.$2.dx.compareTo(b.$2.dx) : a.$2.dy.compareTo(b.$2.dy));
    return [for (final (entityId, _) in places) entityId];
  }

  testTiles('the mirror shows the own name, and only that', (tester, home, show) async {
    await show(mirrorWith([tile('sensor.bedroom', 'medium', name: 'Bedroom'), tile('light.hall', 'small')]), const Size(540, 400));
    expect(find.text('Bedroom'), findsOneWidget);
    expect(find.text('20.5°C'), findsOneWidget);
    expect(find.textContaining('Climate'), findsNothing);
    expect(find.textContaining('sensor.'), findsNothing);
    expect(find.text('Hall ceiling light'), findsOneWidget, reason: 'without an own name it is the one of Home Assistant');
  });

  group('the order on the mirror', () {
    const sizes = {'s': 'small', 'm': 'medium', 'l': 'large'};
    List<Map<String, dynamic>> tilesOf(String pattern) =>
        [for (final (index, letter) in pattern.split('').indexed) tile('sensor.$index', sizes[letter]!)];
    List<String> firstOf(int count) => [for (var index = 0; index < count; index += 1) 'sensor.$index'];

    for (final pattern in ['mm', 'sml', 'lms', 'smsm', 'mssm', 'ssssl', 'slsm', 'mmmm', 'ssmmll', 'lsslm']) {
      testTiles('is that of the list: $pattern', (tester, home, show) async {
        await show(mirrorWith(tilesOf(pattern)), const Size(1048, 400));
        expect(read(tester), firstOf(pattern.length));
        expect(tester.takeException(), null);
      });
    }

    testTiles('is that of the list in a module with a single row', (tester, home, show) async {
      await show(mirrorWith(tilesOf('lsms'), rows: 8), const Size(1048, 800));
      expect(read(tester), firstOf(4));
    });

    testTiles('gives way when a tile would be hidden otherwise', (tester, home, show) async {
      await show(mirrorWith(tilesOf('ssssl')), const Size(340, 400));
      expect(read(tester).length, 5);
    });

    testTiles('hides the end of the list when there is not enough room', (tester, home, show) async {
      await show(mirrorWith(tilesOf('mmmmmmmmmm')), const Size(340, 400));
      expect(read(tester), firstOf(8));
      expect(find.text('+2 more'), findsOneWidget);
    });

    testTiles('uses the height of a tall module that is only one step high on the grid', (tester, home, show) async {
      await show(mirrorWith(tilesOf('mmmmmmmmmmmm'), rows: 8), const Size(1048, 3000));
      expect(read(tester), firstOf(12));
      expect(find.textContaining('more'), findsNothing);
    });

    testTiles('says also in a low module how many tiles have no room', (tester, home, show) async {
      await show(mirrorWith(tilesOf('mmmm'), rows: 8, locale: 'de'), const Size(340, 1040));
      final shown = read(tester).length;
      expect(shown, lessThan(4));
      expect(find.text('+${4 - shown} weitere'), findsOneWidget);
      final label = tester.getRect(find.textContaining('weitere'));
      for (final tile in tester.widgetList(find.byType(HATileView))) {
        expect(tester.getRect(find.byWidget(tile)).bottom, lessThanOrEqualTo(label.top));
      }
      expect(tester.takeException(), null);
    });
  });

  testTiles('a module that is much too small shows one tile and no error', (tester, home, show) async {
    await show(mirrorWith([tile('climate.living', 'large'), tile('light.hall', 'small')], rows: 8), const Size(100, 480));
    expect(read(tester), ['climate.living']);
    expect(tester.takeException(), null);
  });

  testTiles('everything fits on a tile of any size', (tester, home, show) async {
    const names = ['Hall', 'Schlafzimmer im Dachgeschoss links', 'Donaudampfschifffahrtsgesellschaft', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW'];
    final things = [...flat().keys, 'sensor.gone'];
    for (var width = 240.0; width < 1100; width += 47) {
      for (final (index, name) in names.indexed) {
        final tiles = [
          for (final (at, entityId) in things.indexed) tile(entityId, HATileDisplayType.values[(at + index) % 3].name, name: name, color: at.isEven ? '#3b82f6' : null),
        ];
        await show(mirrorWith(tiles, rows: index.isEven ? 1 : 8), Size(width, index.isEven ? width * 0.7 : width * 3));
        expect(tester.takeException(), null, reason: '$name on $width');
      }
    }
  });

  testTiles('a name does not break in the middle of a word', (tester, home, show) async {
    // Wide letters, as in the wider fonts that a family can choose.
    const names = ['WWWWWWWWW', 'Schlafzimmer', 'WWWWWWWW oben'];
    final tiles = [for (final (at, name) in names.indexed) tile(['sensor.bedroom', 'sensor.bath', 'light.hall'][at], 'medium', name: name)];
    for (var width = 700.0; width < 1100; width += 12) {
      await show(mirrorWith(tiles, rows: 8), Size(width, 1200));
      for (final name in names) {
        final paragraph = tester.renderObject<RenderParagraph>(find.descendant(of: find.text(name), matching: find.byType(RichText)));
        for (final word in RegExp(r'\S+').allMatches(name)) {
          final rows = paragraph.getBoxesForSelection(TextSelection(baseOffset: word.start, extentOffset: word.end)).map((box) => box.top.round()).toSet();
          expect(rows.length, 1, reason: '$name on $width');
        }
        expect(paragraph.didExceedMaxLines, false, reason: '$name on $width');
      }
    }
  });

  testTiles('says why there is no value, and that old values are old', (tester, home, show) async {
    final tiles = [tile('sensor.balcony', 'medium', name: 'Balcony'), tile('sensor.gone', 'medium'), tile('light.hall', 'medium')];
    await show(mirrorWith(tiles, locale: 'de'), const Size(540, 400));
    expect(find.text('Balcony'), findsOneWidget);
    expect(find.text('Nicht erreichbar'), findsOneWidget);
    expect(find.text('sensor.gone'), findsOneWidget);
    expect(find.text('Nicht in Home Assistant'), findsOneWidget);
    expect(find.textContaining('Stand'), findsNothing);

    await tester.pump(const Duration(minutes: 5));
    home
      ..isReachable = false
      ..drop();
    await tester.pump();
    await tester.pump(const Duration(minutes: 5));
    expect(find.text('Stand 07:05'), findsOneWidget);
    expect(find.text('AN'), findsOneWidget, reason: 'the last value stays');

    home.isReachable = true;
    await tester.pump(const Duration(minutes: 1));
    await tester.pump();
    await tester.pump();
    expect(find.textContaining('Stand'), findsNothing);
  });

  testWidgets('a new order and a new name are there at once, without a new connection', (tester) async {
    tester.view
      ..physicalSize = const Size(1048, 400)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final home = FakeHome(flat());
    final config = StateProvider((ref) => mirrorWith([tile('light.hall', 'medium'), tile('sensor.bedroom', 'medium')]));
    final container = ProviderContainer(overrides: [
      haSocketProvider.overrideWithValue(home.open),
      configStreamProvider.overrideWith((ref) => Stream.value(ref.watch(config))),
    ]);
    await tester.pumpWidget(UncontrolledProviderScope(
      container: container,
      child: MaterialApp(home: Consumer(builder: (context, ref, _) {
        final module = ref.watch(config)['gridLayout']['modules'][0]['config'];
        return Material(child: HomeAssistantModule(config: module));
      })),
    ));
    await tester.pump();
    await tester.pump();
    expect(read(tester), ['light.hall', 'sensor.bedroom']);
    container.read(config.notifier).state = mirrorWith([tile('sensor.bedroom', 'medium', name: 'Bedroom'), tile('light.hall', 'medium')]);
    await tester.pump();
    expect(read(tester), ['sensor.bedroom', 'light.hall']);
    expect(find.text('Bedroom'), findsOneWidget);
    expect(find.text('20.5°C'), findsOneWidget);
    await tester.pump(const Duration(seconds: 1));
    expect(home.tries.length, 1);
    await tester.pumpWidget(const SizedBox());
    container.dispose();
  });

  group('pictures', () {
    void picture(String name, List<Map<String, dynamic>> tiles, {Size size = const Size(540, 400), String locale = 'en', int rows = 1, Future<void> Function(WidgetTester, FakeHome)? then}) {
      testTiles(name, (tester, home, show) async {
        await show(mirrorWith(tiles, locale: locale, rows: rows), size);
        await then?.call(tester, home);
        await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/$name.png'));
      }, skip: !drawsTheSame);
    }

    picture('ha_standard', [
      tile('climate.living', 'large'),
      tile('light.hall', 'small'),
      tile('light.attic', 'small'),
      tile('sensor.bedroom', 'medium'),
      tile('sensor.bath', 'medium'),
      tile('lock.door', 'medium'),
      tile('sensor.power', 'medium'),
    ], size: const Size(1048, 400));

    // The first row is on, the second one is off.
    picture('ha_colors_on_off', [
      for (final entityId in ['light.hall', 'light.attic'])
        for (final color in ['#ef4444', '#facc15', '#3b82f6', '#ffffff', '#000000', '#0a0a2a']) tile(entityId, 'small', name: color, color: color),
    ], size: const Size(760, 340));

    picture('ha_colors_values', [
      for (final color in ['#ef4444', '#facc15', '#3b82f6', '#ffffff', '#000000', '#14b8a6']) tile('sensor.bedroom', 'medium', name: 'Bedroom', color: color),
    ], size: const Size(860, 340));

    picture('ha_long_names', [
      tile('sensor.bedroom', 'large', name: 'Schlafzimmer im Dachgeschoss links', color: '#3b82f6'),
      tile('light.hall', 'small', name: 'Waschmaschinenraum'),
      tile('sensor.bath', 'small', name: 'Schlafzimmer'),
      tile('sensor.power', 'medium', name: 'Stromverbrauch der Waschmaschine'),
      tile('switch.coffee', 'medium', name: 'Kaffeemaschine', color: '#facc15'),
      tile('sensor.bedroom', 'medium', name: 'Schlafzimmer'),
    ], size: const Size(1048, 400));

    picture('ha_unavailable', [
      tile('sensor.balcony', 'large', name: 'Balkon', color: '#3b82f6'),
      tile('sensor.balcony', 'small', name: 'Balkon'),
      tile('light.hall', 'small', name: 'Flur'),
      tile('sensor.gone', 'medium', name: 'Keller'),
      tile('sensor.balcony', 'medium'),
      tile('sensor.bedroom', 'medium', name: 'Schlafzimmer'),
    ], size: const Size(1048, 400), locale: 'de');

    picture('ha_old_values', [
      tile('sensor.bedroom', 'medium', name: 'Schlafzimmer'),
      tile('light.hall', 'medium', name: 'Flur'),
    ], locale: 'de', then: (tester, home) async {
      home
        ..isReachable = false
        ..drop();
      await tester.pump();
      await tester.pump();
    });

    picture('ha_single_row', [
      tile('light.hall', 'small', name: 'Hall'),
      tile('sensor.bedroom', 'medium', name: 'Bedroom'),
      tile('climate.living', 'large'),
    ], size: const Size(540, 120 * 8), rows: 8);
  });
}
