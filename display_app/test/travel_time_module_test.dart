import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/widgets/modules/travel_time_module.dart';

import 'support/display.dart';

Map<String, dynamic> mirrorWith(int ways) => {
      'system': {'displayLocale': 'de'},
      'gridLayout': {
        'columns': 1, 'rows': 1, 'gap': 0, //
        'modules': [
          {
            'type': 'travel_time', 'x': 0, 'y': 0, 'w': 1, 'h': 1, //
            'config': {'items': [for (var way = 1; way <= ways; way += 1) {'id': 'way_$way', 'label': 'Weg $way', 'enabled': true}]},
          },
        ],
      },
    };

void main() {
  setUpAll(prepareDisplay);

  for (final (size, ways) in [(const Size(540, 280), 6), (const Size(540, 280), 14), (const Size(1080, 400), 40), (const Size(300, 160), 5), (const Size(260, 90), 9)]) {
    testMirror('$ways ways on ${size.width} x ${size.height}: none lies outside, and the mirror says how many are missing', (tester) async {
      final backend = FakeBackend(routes: [
        for (var way = 1; way <= ways; way += 1) {'id': 'way_$way', 'label': 'Weg $way', 'mode': 'car', 'status': 'live', 'code': '', 'durationMinutes': 12},
      ]);
      await pumpMirror(tester, backend, config: mirrorWith(ways), size: size, clock: clockFrom(tester, DateTime(2026, 3, 18, 7)));
      final names = [
        for (var way = 1; way <= ways; way += 1)
          if (find.text('Weg $way').evaluate().isNotEmpty) way,
      ];
      expect(names, [for (var way = 1; way <= names.length; way += 1) way], reason: 'the first ones, in their order');
      expect(names, isNotEmpty);
      final box = tester.getRect(find.byType(TravelTimeModule));
      for (final way in names) {
        expect(tester.getRect(find.text('Weg $way')).bottom, lessThanOrEqualTo(box.bottom));
      }
      if (names.length < ways && size.height > 100) {
        expect(tester.getRect(find.text('+${ways - names.length} weitere')).bottom, lessThanOrEqualTo(box.bottom));
      }
      expect(tester.takeException(), null);
    });
  }
}
