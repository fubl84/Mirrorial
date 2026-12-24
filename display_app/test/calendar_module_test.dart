import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/display.dart';

void main() {
  testMirror('a calendar that is switched off leaves the wall with the next answer about the brief, not five minutes later', (tester) async {
    final day = DateTime(2026, 3, 18, 7);
    final backend = FakeBackend(
      card: {'lines': []},
      events: [
        {'id': 'a', 'title': 'Schwimmen', 'start': '2026-03-18T15:00:00.000', 'end': '2026-03-18T16:00:00.000', 'isAllDay': false, 'calendarSummary': 'Sport'},
      ],
      eventsName: 'aaaaaaaa',
    );
    final config = {
      'system': {'displayLocale': 'de'},
      'gridLayout': {
        'columns': 1, 'rows': 1, 'gap': 0, //
        'modules': [
          {'type': 'calendar', 'x': 0, 'y': 0, 'w': 1, 'h': 1, 'config': {}},
        ],
      },
    };
    await pumpMirror(tester, backend, config: config, size: const Size(1080, 800), clock: clockFrom(tester, day));
    await tester.pump(const Duration(seconds: 2));
    expect(find.textContaining('Schwimmen'), findsWidgets);
    backend
      ..events = []
      ..eventsName = 'bbbbbbbb';
    for (var second = 0; second < 65; second += 1) {
      await tester.pump(const Duration(seconds: 1));
    }
    expect(find.textContaining('Schwimmen'), findsNothing);
  });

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

  group('at Christmas, when it is lower, a day still shows', () {
    /// How often each text stands on the days of the hall.
    Future<int Function(String)> hang(WidgetTester tester, int timed, {bool holidays = false}) async {
      final titles = ['Krippenspiel', 'Bescherung', 'Raclette', 'Christmette'].take(timed);
      await pumpMirror(
        tester,
        FakeBackend(events: [
          if (holidays) event('Weihnachtsferien', '2026-12-23', '2027-01-07', isAllDay: true),
          for (final (i, title) in titles.indexed) event(title, '2026-12-26T${14 + 2 * i}:00:00', '2026-12-26T${15 + 2 * i}:00:00'),
        ]),
        config: hallMirror(),
        size: const Size(1080, 1920),
        clock: () => DateTime(2026, 12, 23, 12),
      );
      expect(find.text('Sa. 26 Dez.'), findsOneWidget);
      return (text) => find.text(text).evaluate().length;
    }

    testMirror('three entries', (tester) async {
      final count = await hang(tester, 3);
      expect([count('Krippenspiel'), count('Bescherung'), count('Raclette')], [1, 1, 1]);
      expect(find.textContaining('mehr'), findsNothing);
    });

    testMirror('the holidays, two entries and how many more there are', (tester) async {
      final count = await hang(tester, 4, holidays: true);
      expect([count('Weihnachtsferien'), count('Krippenspiel'), count('Bescherung'), count('Raclette')], [4, 1, 1, 0]);
      expect(find.textContaining('+2 mehr'), findsOneWidget);
    });
  });
}
