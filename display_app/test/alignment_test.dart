import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/layout/layout_helpers.dart';
import 'package:mirrorial_display/services/ha_service.dart';
import 'package:mirrorial_display/widgets/flex_grid.dart';
import 'package:mirrorial_display/widgets/modules/daily_brief_module.dart';
import 'package:mirrorial_display/widgets/modules/ha_tile.dart';
import 'package:mirrorial_display/widgets/modules/hours_ahead_module.dart';
import 'package:mirrorial_display/widgets/modules/house_check_module.dart';

import 'support/air.dart';
import 'support/display.dart';
import 'support/home_assistant.dart';
import 'support/hours.dart';
import 'support/house.dart';

/// How much space is left and right of the content, with every setting of the alignment. A module does the same on its own and as a
/// page that takes turns with others.
void main() {
  setUpAll(prepareDisplay);

  final now = DateTime(2026, 3, 18, 14, 20);
  const login = {'url': 'http://ha.example:8123', 'token': 'good-token'};
  const w = 20, h = 10, place = Size(1080, 1920);

  Future<(double, double)> spacesOf(WidgetTester tester, String type, String align, {required bool takesTurns}) async {
    final home = FakeHome({...quietHouse(), 'binary_sensor.window_bath': windowOf('Fenster Bad', 'on')});
    final backend = HoursBackend(weather: weatherFrom(now, [for (var hour = 0; hour < 12; hour += 1) ('cloudy', 10, 0)]))..card = cardOf(['15:00 Lena: Zahnarzt', '~ Sturmböen'], until: now.add(const Duration(hours: 1)));
    final (content, config) = switch (type) {
      'home_assistant' => (find.byType(HATileView), {...login, 'entities': [for (final id in ['lock.front', 'cover.garage']) {'entityId': id, 'displayType': 'small'}]}),
      'air' => (find.descendant(of: airTile, matching: find.byWidgetPredicate((widget) => widget is Icon || widget is Text)), airPart(w, h)['config'] as Map<String, dynamic>),
      'house_check' => (find.descendant(of: find.byType(HouseCheckModule), matching: find.byWidgetPredicate((widget) => widget is Icon || widget is Text)), {...login, 'things': [{'entityId': 'binary_sensor.window_bath', 'name': ''}]}),
      'hours_ahead' => (find.descendant(of: find.byType(HoursAheadModule), matching: find.textContaining(':00')), <String, dynamic>{}),
      _ => (find.descendant(of: find.byType(DailyBriefModule), matching: find.byType(Text)), <String, dynamic>{}),
    };
    final module = {'type': type, 'align': align, 'config': config};
    await pumpMirror(
      tester,
      backend,
      config: {
        ...hoursOnly(w, h),
        'gridLayouts': {
          'portrait': {
            'columns': 24, 'rows': 48, 'gap': 16, //
            'modules': [
              {
                ...takesTurns ? {'type': 'module_rotator', 'config': {'rotationSeconds': 120, 'modules': [module, {'type': 'clock'}]}} : module,
                'x': 0, 'y': 0, 'w': w, 'h': h, //
              },
            ],
          },
          'landscape': {'columns': 30, 'rows': 20, 'gap': 16, 'modules': [{'type': 'weather', 'x': 0, 'y': 0, 'w': 5, 'h': 5, 'config': bremen}]},
        },
      },
      size: place,
      clock: clockFrom(tester, now),
      overrides: [haSocketProvider.overrideWithValue(home.open)],
    );
    await tester.pump(const Duration(seconds: 1));
    final inside = tester.getRect(find.descendant(of: find.byType(FlexGrid), matching: find.byType(Container)).first).deflate(modulePadding);
    final all = [for (final element in content.evaluate()) tester.getRect(find.byElementPredicate((each) => each == element))].reduce((a, b) => a.expandToInclude(b));
    closeHouse(tester);
    await takeDown(tester);
    return (all.left - inside.left, inside.right - all.right);
  }

  for (final takesTurns in [false, true]) {
    for (final type in ['air', 'home_assistant', 'house_check', 'hours_ahead', 'daily_brief']) {
      testWidgets('$type ${takesTurns ? 'as a page' : 'on its own'}', (tester) async {
        Future<(double, double)> spaces(String align) => spacesOf(tester, type, align, takesTurns: takesTurns);

        final (startLeft, startRight) = await spaces('start');
        expect(startLeft, closeTo(0, 1.5));
        expect(startRight, greaterThan(10));

        final (centerLeft, centerRight) = await spaces('center');
        expect(centerLeft, greaterThan(5));
        expect(centerLeft, closeTo(centerRight, 2.5));

        final (endLeft, endRight) = await spaces('end');
        expect(endLeft, greaterThan(10));
        expect(endRight, closeTo(0, 2.5));

        final (fullLeft, fullRight) = await spaces('stretch');
        switch (type) {
          case 'home_assistant':
            expect([fullLeft, fullRight], everyElement(closeTo(0, 1.5)), reason: 'the tiles fill the width');
          case 'hours_ahead':
            expect(fullLeft, closeTo(fullRight, 2.5), reason: 'the columns fill the width');
          case _:
            expect(fullLeft, closeTo(0, 1.5), reason: 'texts are read from the left');
        }
      });
    }
  }
}
