import 'dart:ffi' show Abi;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/display.dart';

/// Pictures of the card with the font of the mirror. The texts are those that the backend tests expect.
///
/// Another Flutter version or another system draws letters a little differently. So the pictures are only compared where
/// they were drawn, with the version that builds the display (scripts/build_display.sh). To draw them again:
/// flutter test --update-goldens
final drawsTheSame = FlutterVersion.version == '3.38.4' && Abi.current() == Abi.linuxX64;

void main() {
  setUpAll(prepareDisplay);

  final now = DateTime(2026, 3, 19, 7);

  void picture(String name, List<String> texts, {required Size size, String locale = 'de'}) {
    testMirror(name, (tester) async {
      final backend = FakeBackend(card: cardOf(texts, until: now.add(const Duration(hours: 1))));
      await pumpMirror(tester, backend, config: briefOnly(locale: locale), size: size, clock: () => now);
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/$name.png'));
    }, skip: !drawsTheSame);
  }

  for (final locale in ['de', 'en']) {
    picture('chaotic_day_0700_$locale', expectedCard('2026-03-19', '07:00', locale), size: const Size(1080, 440), locale: locale);
    picture('travel_day_0700_$locale', expectedCard('2026-03-25', '07:00', locale), size: const Size(1080, 440), locale: locale);
    picture('travel_day_1900_$locale', expectedCard('2026-03-25', '19:00', locale), size: const Size(1080, 440), locale: locale);
  }
  picture('chaotic_day_0700_de_560', expectedCard('2026-03-19', '07:00', 'de'), size: const Size(560, 440));
  picture('longest_detail_560', longestDetail(), size: const Size(560, 160));
  picture('note_dropped', expectedCard('2026-03-19', '19:00', 'de'), size: const Size(1080, 370));
  picture('note_and_line_dropped', expectedCard('2026-03-19', '19:00', 'de'), size: const Size(1080, 300));
  // The longest title that the backend puts into one row (ONE_ROW in backend/src/brief/lines.js).
  picture('not_fixed_yet', ['Morgen Jonas: Valencia bis Sonntag (noch nicht fest)'], size: const Size(1080, 160));
  picture('not_fixed_yet_560', ['Morgen Jonas: Valencia bis Sonntag (noch nicht fest)'], size: const Size(560, 160));
  picture('next_entry', ['Donnerstag 15:00 Kinderarzt Ben U8'], size: const Size(1080, 160));
  picture('next_entry_all_day', ['Donnerstag Lena: Urlaub bis Freitag'], size: const Size(1080, 160));

  testMirror('empty_card_next_to_calendar', (tester) async {
    final backend = FakeBackend(card: {'lines': [], 'note': null}, events: [
      for (final (index, title) in ['Mia: Schwimmen', 'Kinderarzt Ben U8', 'Lena: Zahnarzt'].indexed)
        {'id': title, 'title': title, 'start': '2026-03-${19 + index}T10:00:00', 'end': '2026-03-${19 + index}T11:00:00'},
    ]);
    final config = briefOnly();
    config['gridLayout'] = {
      'columns': 1,
      'rows': 2,
      'gap': 16,
      'modules': [
        {'type': 'daily_brief', 'x': 0, 'y': 0, 'w': 1, 'h': 1},
        {'type': 'calendar', 'x': 0, 'y': 1, 'w': 1, 'h': 1},
      ],
    };
    await pumpMirror(tester, backend, config: config, size: const Size(1080, 800), clock: () => now);
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/empty_card_next_to_calendar.png'));
  }, skip: !drawsTheSame);
}
