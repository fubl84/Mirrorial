import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/display.dart';

void main() {
  setUpAll(prepareDisplay);

  final now = DateTime(2026, 3, 19, 13);
  Map<String, dynamic> event(String title, String start, String end, {bool isAllDay = false}) =>
      {'id': title, 'title': title, 'start': start, 'end': end, 'isAllDay': isAllDay};

  /// The rows of the list, "title | time | day", as they stand on the mirror.
  Future<List<String>> rowsOf(WidgetTester tester, List<Map<String, dynamic>> events) async {
    final config = briefOnly();
    config['gridLayout'] = {
      'columns': 1,
      'rows': 1,
      'gap': 16,
      'modules': [
        {'type': 'calendar', 'x': 0, 'y': 0, 'w': 1, 'h': 1},
      ],
    };
    await pumpMirror(tester, FakeBackend(events: events), config: config, size: const Size(1080, 800), clock: () => now);
    final texts = tester.widgetList<Text>(find.byType(Text)).map((text) => text.data!).skip(1).toList();
    return [for (var i = 0; i < texts.length; i += 3) texts.sublist(i, i + 3).join(' | ')];
  }

  testMirror('the list names the right day, and what was over yesterday is not in it', (tester) async {
    final rows = await rowsOf(tester, [
      event('Kino', '2026-03-18T20:00:00', '2026-03-18T22:30:00'),
      event('Ausflug', '2026-03-18', '2026-03-19', isAllDay: true),
      event('Nachtdienst', '2026-03-18T21:00:00', '2026-03-19T06:00:00'),
      event('Ferien', '2026-03-18', '2026-03-21', isAllDay: true),
      event('Zahnarzt', '2026-03-19T09:00:00', '2026-03-19T10:00:00'),
      event('Turnen', '2026-03-20T00:30:00', '2026-03-20T01:00:00'),
      event('Zoo', '2026-03-21', '2026-03-22', isAllDay: true),
    ]);
    expect(rows, [
      'Nachtdienst | 21:00 - 06:00 | Mi., 18 März',
      'Ferien | Ganztägig | Mi., 18 März',
      'Zahnarzt | 09:00 - 10:00 | Heute',
      'Turnen | 00:30 - 01:00 | Morgen',
      'Zoo | Ganztägig | Sa., 21 März',
    ]);
  });

  testMirror('when everything is over it says so', (tester) async {
    await rowsOf(tester, [event('Kino', '2026-03-18T20:00:00', '2026-03-18T22:30:00')]);
    expect(find.text('Keine anstehenden Termine'), findsOneWidget);
  });
}
