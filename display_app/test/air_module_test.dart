import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/air.dart';
import 'support/display.dart';
import 'support/layouts.dart';

void main() {
  setUpAll(prepareDisplay);

  const amber = Color(0xFFFBBF24);

  Future<void> passMinutes(WidgetTester tester, int minutes) async {
    for (var minute = 0; minute < minutes; minute += 1) {
      await tester.pump(const Duration(minutes: 1));
    }
  }

  // ---- what is raised ----

  testMirror('what is raised, each in one line, and only the high ones stand out', (tester) async {
    await hangAir(tester, AirBackend(airOf(everythingRaised)), part: airPart(12, 8));
    expect(readAir(tester), ['Birkenpollen hoch', 'Gräserpollen sehr hoch', 'UV 7 gegen 13:00', 'Luft schlecht', 'Erlenpollen mäßig']);
    expect([for (final text in ['hoch', 'gegen 13:00', 'schlecht']) airColor(tester, text)], everyElement(amber));
    expect(airColor(tester, 'mäßig'), isNot(amber));
    expect(airColor(tester, 'Erlenpollen'), airColor(tester, 'mäßig'));
    expect(airColor(tester, 'Birkenpollen'), isNot(airColor(tester, 'Erlenpollen')));
  });

  testMirror('in English', (tester) async {
    await hangAir(tester, AirBackend(airOf(everythingRaised)), part: airPart(12, 8), locale: 'en');
    expect(readAir(tester), ['Birch pollen high', 'Grass pollen very high', 'UV 7 around 13:00', 'Air poor', 'Alder pollen moderate']);
  });

  testMirror('every kind and every level has its word in both languages', (tester) async {
    for (final locale in ['de', 'en']) {
      final all = [for (final what in ['alder', 'birch', 'grass', 'mugwort', 'ragweed', 'olive']) raised(what, 'very_high'), {...uv(11, 13), 'level': 'extreme'}, raised('air', 'very_poor')];
      for (final items in [all, [raised('air', 'extremely_poor')]]) {
        await hangAir(tester, AirBackend(airOf(items)), part: airPart(12, 12), locale: locale);
        expect(readAir(tester), hasLength(items.length));
        expect(readAir(tester).join(), isNot(contains('_')));
      }
    }
  });

  testMirror('in the hour in which the sun is the strongest it says so', (tester) async {
    await hangAir(tester, AirBackend(airOf([uv(4, 13, isNow: true)])));
    expect(readAir(tester), ['UV 4 jetzt']);
    expect(airColor(tester, 'jetzt'), isNot(amber), reason: 'moderate');
  });

  testMirror('only what the family has chosen', (tester) async {
    for (final (part, says) in [
      (airPart(12, 8, pollen: ['grass']), ['Gräserpollen sehr hoch', 'UV 7 gegen 13:00', 'Luft schlecht']),
      (airPart(12, 8, uv: false, air: false), ['Birkenpollen hoch', 'Gräserpollen sehr hoch', 'Erlenpollen mäßig']),
      (airPart(12, 8, pollen: ['olive'], air: false), ['UV 7 gegen 13:00']),
    ]) {
      await hangAir(tester, AirBackend(airOf(everythingRaised)), part: part);
      expect(readAir(tester), says);
    }
  });

  // ---- nothing ----

  testMirror('when nothing is raised, one calm line names what was looked at, and nothing else', (tester) async {
    for (final (part, hasPollen, german, english) in [
      (airPart(12, 6), true, 'Pollen, UV und Luft unauffällig', 'Pollen, UV and air are fine'),
      (airPart(12, 6), false, 'UV und Luft unauffällig', 'UV and air are fine'),
      (airPart(12, 6, pollen: ['birch'], uv: false), true, 'Birkenpollen und Luft unauffällig', 'Birch pollen and air are fine'),
      (airPart(12, 6, pollen: [], uv: false), true, 'Luft unauffällig', 'Air is fine'),
      (airPart(12, 6, uv: false, air: false), false, 'Pollenwerte gibt es nur für Europa', 'Pollen forecasts exist only for Europe'),
      (airPart(12, 6, pollen: [], uv: false, air: false), true, 'Noch nichts ausgewählt', 'Nothing chosen yet'),
    ]) {
      for (final (locale, text) in [('de', german), ('en', english)]) {
        await hangAir(tester, AirBackend(airOf([], hasPollen: hasPollen)), part: part, locale: locale);
        expect(readAir(tester), [text]);
      }
    }
  });

  // ---- honesty ----

  testMirror('old values say from when they are', (tester) async {
    await hangAir(tester, AirBackend(airOf([raised('birch')], isOld: true, at: DateTime(2026, 4, 17, 23, 40))));
    expect(readAir(tester), ['Stand 23:40', 'Birkenpollen hoch']);
  });

  testMirror('without a place, without an answer, and for a place that nobody knows', (tester) async {
    final backend = AirBackend(airOf([]));
    await hangAir(tester, backend, hasPlace: false);
    expect(readAir(tester), ['Noch kein Ort für das Wetter']);
    expect(backend.questions, isEmpty);
    await hangAir(tester, AirBackend(null));
    expect(readAir(tester), ['Keine Werte im Moment']);
    await hangAir(tester, AirBackend(null)..status = 404);
    expect(readAir(tester), ['Ort nicht gefunden']);
  });

  testMirror('when the backend goes away the values stay with a mark, until the day is over', (tester) async {
    final backend = AirBackend(airOf([raised('birch')]));
    await hangAir(tester, backend, clock: clockFrom(tester, april));
    backend.air = null;
    await tester.pump(const Duration(minutes: 9));
    expect(readAir(tester), ['Birkenpollen hoch']);
    await passMinutes(tester, 6);
    expect(readAir(tester), ['Stand 07:02', 'Birkenpollen hoch']);
    await passMinutes(tester, 60 * 17);
    expect(readAir(tester), ['Keine Werte im Moment'], reason: 'those of yesterday say nothing about today');
    backend.air = {...airOf([]), 'until': DateTime(2026, 4, 20).toUtc().toIso8601String()};
    await passMinutes(tester, 2);
    expect(readAir(tester), ['Pollen, UV und Luft unauffällig']);
  });

  testMirror('it asks for the place of the weather part, every ten minutes', (tester) async {
    final backend = AirBackend(airOf([]));
    await hangAir(tester, backend);
    expect(backend.questions, ['/api/display/air?lat=52.52&lon=13.41']);
    await passMinutes(tester, 60);
    expect(backend.questions.length, inInclusiveRange(6, 8));
  });

  testMirror('a mirror without this tile asks for nothing', (tester) async {
    final backend = AirBackend(airOf([]));
    await hangAir(tester, backend, part: {'type': 'clock', 'x': 0, 'y': 0, 'w': 12, 'h': 6});
    await passMinutes(tester, 15);
    expect(backend.questions, isEmpty);
  });

  testMirror('it reads the examples of the contract', (tester) async {
    final examples = (jsonDecode(File('../backend/test/fixtures/contract/air.json').readAsStringSync()) as List).cast<Map<String, dynamic>>();
    for (final (index, first) in ['Birkenpollen', 'UV 7'].indexed) {
      await hangAir(tester, AirBackend(examples[index]['answer'] as Map<String, dynamic>), clock: clockFrom(tester, DateTime.parse('2026-04-18T05:02:00Z')));
      expect(readAir(tester).first, startsWith(first));
      expect(readAir(tester), hasLength(2));
    }
  });

  // ---- room ----

  testMirror('in every size, letter size and language nothing is cut off, and what has no room is counted', (tester) async {
    for (final locale in ['de', 'en']) {
      for (final fontSize in [12, 16, 24]) {
        for (final (w, h, size) in [(8, 4, portrait), (6, 3, landscape), (12, 6, portrait), (10, 5, landscape), (24, 4, portrait), (8, 20, portrait), (4, 2, portrait)]) {
          for (final items in [[...everythingRaised, raised('ragweed', 'moderate'), raised('mugwort', 'moderate')], [raised('ragweed', 'very_high')], <Map<String, dynamic>>[]]) {
            final reason = '$locale $fontSize ${w}x$h ${items.length}';
            await hangAir(tester, AirBackend(airOf(items)), part: airPart(w, h), size: size, locale: locale, fontSize: fontSize);
            expect(tester.takeException(), isNull, reason: reason);
            final lines = readAir(tester), tile = tester.getRect(airTile).inflate(0.5);
            for (final text in find.descendant(of: airTile, matching: find.byType(Text)).evaluate()) {
              final rect = tester.getRect(find.byWidget(text.widget));
              expect(tile.contains(rect.topLeft) && tile.contains(rect.bottomRight), isTrue, reason: '$reason: ${(text.widget as Text).data}');
            }
            if (items.length > 1) {
              final hidden = [for (final line in lines) RegExp(r'\+(\d+)').firstMatch(line)?[1]].nonNulls.map(int.parse).firstOrNull ?? 0;
              final shown = lines.where((line) => !line.startsWith('+')).length;
              expect(shown + hidden, items.length, reason: reason);
              expect(lines.first, startsWith(locale == 'de' ? 'Birkenpollen' : 'Birch pollen'), reason: '$reason: the most important one stays');
            }
          }
        }
      }
    }
  });
}
