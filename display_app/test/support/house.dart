import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/services/ha_service.dart';
import 'package:mirrorial_display/widgets/modules/house_check_module.dart';

import 'departures.dart' show mirrorWith;
import 'display.dart';
import 'home_assistant.dart';
import 'layouts.dart';

/// One thing as Home Assistant has it. All of them belong to the invented house of the family Bergmann.
Map<String, dynamic> thingOf(String state, {String? name, String deviceClass = ''}) => {
      'state': state,
      'attributes': {if (name != null) 'friendly_name': name, if (deviceClass.isNotEmpty) 'device_class': deviceClass},
    };

Map<String, dynamic> windowOf(String name, String state) => thingOf(state, name: name, deviceClass: 'window');

/// The house when everybody has done what they should.
Map<String, Map<String, dynamic>> quietHouse() => {
      'binary_sensor.window_bath': windowOf('Fenster Bad', 'off'),
      'binary_sensor.window_kitchen': windowOf('Fenster Küche', 'off'),
      'binary_sensor.window_mia': windowOf('Fenster Mia', 'off'),
      'binary_sensor.terrace': thingOf('off', name: 'Terrassentür', deviceClass: 'door'),
      'binary_sensor.water': thingOf('off', name: 'Waschküche', deviceClass: 'moisture'),
      'binary_sensor.smoke': thingOf('off', name: 'Flur oben', deviceClass: 'smoke'),
      'lock.front': thingOf('locked', name: 'Haustür'),
      'cover.garage': thingOf('closed', name: 'Garage', deviceClass: 'garage'),
      'switch.stove': thingOf('off', name: 'Herd'),
      for (final (index, room) in ['Flur', 'Küche', 'Bad', 'Wohnzimmer', 'Keller'].indexed) 'light.lamp_$index': thingOf('off', name: 'Licht $room'),
    };

/// [things] are ids, or as they stand in the settings.
Map<String, dynamic> housePart(int w, int h, Iterable<Object?> things, {String align = 'stretch', int y = 0, Map<String, dynamic> login = const {'url': 'http://ha.example:8123', 'token': 'good-token'}}) => {
      'type': 'house_check', 'x': 0, 'y': y, 'w': w, 'h': h, 'align': align, //
      'config': {'things': [for (final thing in things) thing is String ? {'entityId': thing, 'name': ''} : thing], ...login},
    };

/// Shows a mirror with this house check, or with [parts], connected to [home] as the real one is.
Future<void> hangHouse(
  WidgetTester tester,
  FakeHome home, {
  int w = 12, int h = 8, Iterable<Object?>? things, List<Map<String, dynamic>>? parts, String align = 'stretch', //
  Size size = portrait, String locale = 'de', num fontSize = 16, num gap = 8, DateTime? start, Map<String, dynamic>? festive, List<Override> overrides = const [],
}) async {
  closeHouse(tester);
  if (find.byType(UncontrolledProviderScope).evaluate().isNotEmpty) await takeDown(tester); // the next mirror is a new one
  final config = mirrorWith(parts ?? [housePart(w, h, things ?? home.states.keys, align: align)], isUpright: size == portrait, locale: locale, fontSize: fontSize, gap: gap);
  await pumpMirror(
    tester,
    FakeBackend(card: {'lines': []}),
    config: {...config, if (festive != null) 'festive': festive},
    size: size,
    clock: clockFrom(tester, start ?? DateTime(2026, 3, 18, 7, 2)),
    overrides: [haSocketProvider.overrideWithValue(home.open), ...overrides],
  );
}

/// Ends the connection of the mirror that hangs there now, and with it its timers.
void closeHouse(WidgetTester tester) {
  final scope = tester.widgetList<UncontrolledProviderScope>(find.byType(UncontrolledProviderScope)).firstOrNull;
  scope?.container.read(haProvider.notifier).use(null);
}

void testHouse(String description, Future<void> Function(WidgetTester tester) body) => testMirror(description, (tester) async {
      await body(tester);
      closeHouse(tester);
    });

final houseTile = find.byType(HouseCheckModule);

Iterable<Text> _textsIn(WidgetTester tester, Finder where) => tester.widgetList<Text>(find.descendant(of: where, matching: find.byType(Text)));

/// What the tile says, line by line: "Fenster Bad | offen".
List<String> readHouse(WidgetTester tester) {
  final rows = find.descendant(of: houseTile, matching: find.byType(Row)).evaluate().map((row) => find.byWidget(row.widget)).toList();
  final inRows = {for (final row in rows) ..._textsIn(tester, row)};
  final lines = [
    for (final row in rows) (tester.getTopLeft(row).dy, _textsIn(tester, row).map((text) => text.data!).join(' | ')),
    for (final text in _textsIn(tester, houseTile)) if (!inRows.contains(text)) (tester.getTopLeft(find.byWidget(text)).dy, text.data!),
  ]..sort((a, b) => a.$1.compareTo(b.$1));
  return [for (final (_, line) in lines) line];
}

Text houseText(WidgetTester tester, String text) => tester.widget<Text>(find.descendant(of: houseTile, matching: find.text(text)).first);

/// Whether all letters of [text] are there.
bool isWhole(WidgetTester tester, Text text) {
  final painter = TextPainter(text: TextSpan(text: text.data, style: text.style), textDirection: TextDirection.ltr)..layout(maxWidth: math.max(1, tester.getSize(find.byWidget(text)).width + 0.5));
  final lines = painter.computeLineMetrics().length;
  painter.dispose();
  return lines <= (text.maxLines ?? 1);
}
