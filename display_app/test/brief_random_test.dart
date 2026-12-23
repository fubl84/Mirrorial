import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/widgets/modules/daily_brief_module.dart';

import 'support/display.dart';

/// 200 cards that nobody has thought of, on modules of many sizes and with every text size of the settings page.
void main() {
  setUpAll(prepareDisplay);

  const words = [
    'Zahnarzt', 'Elternabend', '3b', 'Kita-Fest', 'Vorstellungsgespräch', 'Donaudampfschifffahrtsgesellschaft', 'ICE 905 nach Berlin', //
    'U8', 'mit', 'Tante Rosi', '(Oma)', 'Abstimmung', 'Quartalsplanung', 'Reise nach Jerusalem', '🎂', 'Hamburg', 'bei', 'Physio',
  ];
  const clauses = [
    'Los um 14:33, in 12 Min.', 'Bus 4 um 14:39', 'Regen ab 14 Uhr', 'Etwa 08:48 statt 08:36', 'Badesachen und Handtuch mitnehmen', //
    'Überschneidet sich mit Telefonat Steuerberater, 10:30 bis 11:00', 'Bis 12:00', 'Leave with the car around 08:00', 'Glätte bis 9 Uhr',
  ];
  const times = [('', '08:36'), ('Morgen', '06:45'), ('Tomorrow', '19:00'), ('Heute', 'Abend'), ('Tonight', ''), ('Jetzt', ''), ('Heute', '')];
  const tentative = ' (noch nicht fest)';
  final now = DateTime(2026, 3, 19, 7);

  Map<String, dynamic> randomCard(Random random) {
    T one<T>(List<T> of) => of[random.nextInt(of.length)];
    String title(int most) => [for (var i = 0; i <= random.nextInt(most); i++) one(words)].join(' ');
    final (count, hasNote) = one([(1, false), (1, true), (2, true), (3, false), (3, true), (3, true), (0, true)]);
    return {
      'lines': [
        for (var i = 0; i < count; i++)
          {
            'key': '$i',
            'tone': one(['act', 'normal']),
            'when': switch (one(times)) { (final day, final time) => {'day': day, 'time': time} },
            // The number tells the lines apart.
            'main': '$i ${title(8)}${random.nextInt(4) == 0 ? tentative : ''}',
            'detail': one([
              [for (var c = random.nextInt(4); c > 0; c--) one(clauses)],
              ['Wer übernimmt?', 'Jonas: ${title(3)} bis 17:00', 'Lena: ${title(3)} bis 18:00'],
            ]),
            'until': now.add(const Duration(days: 9)).toUtc().toIso8601String(),
            'liveUntil': null,
          },
      ],
      'note': hasNote ? 'Note ${title(9)}' : null,
    };
  }

  for (final (index, font) in [12, 16, 22, 32].indexed) {
    testMirror('at the text size $font every text stays on the card and no line is lost without need', (tester) async {
      final random = Random(index);
      const nothing = {'lines': [], 'note': null};
      final backend = FakeBackend(card: nothing);
      await pumpMirror(tester, backend, config: briefOnly(theme: {'fontSizeBase': font}), size: const Size(1080, 400), clock: () => now);
      Future<void> show(Map<String, dynamic> card) async {
        backend.card = card;
        await tester.pump(const Duration(minutes: 1));
        await tester.pump();
        await tester.pump(briefFade);
        await tester.pump(briefFade);
      }

      late Size size;
      for (var i = 0; i < 50; i++) {
        if (i % 5 == 0) {
          await show(nothing);
          size = Size([360.0, 560.0, 720.0, 1080.0, 1600.0][random.nextInt(5)], 120.0 + random.nextInt(900));
          tester.view.physicalSize = size;
        }
        final card = randomCard(random);
        await show(card);
        final reason = 'card $i at $size: $card';
        expect(tester.takeException(), isNull, reason: reason);

        final room = tester.getRect(find.byType(DailyBriefModule));
        final paragraphs = tester.renderObjectList<RenderParagraph>(find.descendant(of: find.byType(DailyBriefModule), matching: find.byType(RichText)));
        for (final paragraph in paragraphs) {
          final at = paragraph.localToGlobal(Offset.zero) & paragraph.size;
          expect(room.inflate(0.01).contains(at.topLeft) && room.inflate(0.01).contains(at.bottomRight), isTrue, reason: '${paragraph.text.toPlainText()} at $at in $room, $reason');
          expect(paragraph.didExceedMaxLines, isFalse, reason: '${paragraph.text.toPlainText()}, $reason');
        }

        final texts = [for (final paragraph in paragraphs) paragraph.text.toPlainText()];
        final lines = card['lines'] as List;
        final shown = [for (final line in lines) texts.where((text) => text.startsWith('${line['key']} ')).singleOrNull].nonNulls.toList();
        final hasNote = texts.any((text) => text.startsWith('Note'));
        for (final (place, text) in shown.indexed) {
          final main = lines[place]['main'] as String;
          expect(text.startsWith(main.substring(0, min(6, main.length))) && text.endsWith(main.endsWith(tentative) ? tentative : ''), isTrue, reason: '$text, $reason');
        }
        expect(shown.length, lines.isEmpty ? 0 : greaterThan(0), reason: reason);
        if (hasNote) {
          expect(shown.length, lines.length, reason: 'the note goes before a line. $reason');
        }
        // Three lines with two rows of title and two of detail, and a note of two rows, need 660 pixels at the normal size.
        final needed = 660 * max(0.68, min(1.0, min(font / 16, room.width / 774)));
        if (room.height >= needed) {
          expect((shown.length, hasNote), (lines.length, card['note'] != null), reason: reason);
        }
      }
    });
  }
}
