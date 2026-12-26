import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
// ignore: implementation_imports, invalid_use_of_internal_member
import 'package:flutter_riverpod/src/internals.dart' show debugCanModifyProviders;
import 'package:flutter_test/flutter_test.dart';

import 'support/departures.dart';
import 'support/display.dart';
import 'support/layouts.dart';

void main() {
  setUpAll(prepareDisplay);

  final now = DateTime(2026, 3, 18, 7, 2);
  DateTime at(int minutes) => now.add(Duration(minutes: minutes));

  /// [rows] is what the backend says, or a function of the question. The clock of the mirror begins at [start].
  Future<BoardBackend> hang(
    WidgetTester tester,
    Object? rows, {
    int w = 12, int h = 8, int walkMinutes = 0, DateTime? start, List<Map<String, dynamic>>? parts, //
    Size size = portrait, String locale = 'de', String timeFormat = '24h', num fontSize = 16, num gap = 8,
  }) async {
    final backend = BoardBackend((_) => rows is List<Map<String, dynamic>> ? boardOf(start ?? now, rows) : rows as Map<String, dynamic>?);
    await pumpMirror(
      tester,
      backend,
      config: mirrorWith(parts ?? [departuresPart(w, h, walkMinutes: walkMinutes)], isUpright: size == portrait, locale: locale, timeFormat: timeFormat, fontSize: fontSize, gap: gap),
      size: size,
      clock: clockFrom(tester, start ?? now),
    );
    return backend;
  }

  Future<void> passMinutes(WidgetTester tester, int minutes) async {
    for (var minute = 0; minute < minutes; minute += 1) {
      await tester.pump(const Duration(minutes: 1));
      await tester.pump();
    }
  }

  // ---- what stands there ----

  testMirror('the example of the contract: line, direction, delay and minutes', (tester) async {
    final examples = jsonDecode(File('../backend/test/fixtures/contract/departures.json').readAsStringSync()) as List;
    final all = examples.firstWhere((example) => example['name'] == 'everything that leaves at a stop');
    // Its times are in UTC, and 6:02 there is some time at this computer.
    final backend = await hang(tester, all['answer'] as Map<String, dynamic>, w: 24, start: DateTime.utc(2026, 3, 18, 6, 2));
    expect(readDepartures(tester).first, 'Am Stern');
    final rows = departureRows(tester);
    expect(rows.take(2), ['6 | Universität | +2 | in 1 Min.', '6 | Flughafen | Plan | in 4 Min.']);
    expect(rows[2], allOf(startsWith('24 | Neue Vahr-Nord | '), endsWith(' | fällt aus')));
    expect(rows.skip(3).take(2), ['RS1 | Bremen-Farge | Gl. 3 | +4 | in 13 Min.', '6 | Riensberg | in 14 Min.']);
    expect(backend.questions.single, all['request']['body']);
  });

  testMirror('from an hour on it is the time of day, in the way of the settings', (tester) async {
    final rows = [leaves(at(59), '6', 'Universität', late: 0), leaves(at(60), '6', 'Flughafen', late: 0), leaves(at(6 * 60), '6', 'Riensberg', late: 0)];
    await hang(tester, rows);
    expect(departureRows(tester), ['6 | Universität | in 59 Min.', '6 | Flughafen | 08:02', '6 | Riensberg | 13:02']);
    await hang(tester, rows, timeFormat: '12h', locale: 'en');
    expect(departureRows(tester), ['6 | Universität | in 59 min', '6 | Flughafen | 08:02 AM', '6 | Riensberg | 01:02 PM']);
  });

  testMirror('a planned time says that it is one: in its row, or in one line for all of them', (tester) async {
    await hang(tester, [leaves(at(5), '6', 'Universität', late: 0), leaves(at(6), '6', 'Flughafen')]);
    expect(departureRows(tester), ['6 | Universität | in 5 Min.', '6 | Flughafen | Plan | in 6 Min.']);
    expect(departureText(tester, 'in 5 Min.').style!.color, isNot(departureText(tester, 'in 6 Min.').style!.color));
    final planned = [for (var minute = 5; minute < 60; minute += 5) leaves(at(minute), '6', 'Universität')];
    await hang(tester, planned);
    expect([readDepartures(tester).last, readDepartures(tester).contains('Plan')], ['Zeiten laut Fahrplan', false]);
    await hang(tester, planned, h: 4);
    expect(departureRows(tester), ['6 | Universität | Plan | in 5 Min.', '6 | Universität | Plan | in 10 Min.', '6 | Universität | Plan | in 15 Min.'], reason: 'there is no room for the line');
  });

  testMirror('a delay is in the minutes, and one that comes earlier says so too', (tester) async {
    await hang(tester, [leaves(at(3), '6', 'Flughafen', late: -1), leaves(at(5), '6', 'Universität', late: 9)]);
    expect(departureRows(tester), ['6 | Flughafen | −1 | in 2 Min.', '6 | Universität | +9 | in 14 Min.']);
  });

  testMirror('a platform goes before a name is cut', (tester) async {
    final rows = [leaves(at(5), 'RS1', 'Bremen-Farge', late: 0, platform: '3'), leaves(at(9), 'RE1', 'Norddeich(Norden) Mole und weiter', late: 0, platform: '10')];
    await hang(tester, rows, w: 24);
    expect(departureRows(tester).first, 'RS1 | Bremen-Farge | Gl. 3 | in 5 Min.');
    await hang(tester, rows, w: 24, locale: 'en');
    expect(departureRows(tester).last, 'RE1 | Norddeich(Norden) Mole und weiter | Pl. 10 | in 9 min');
    await hang(tester, rows);
    expect(departureRows(tester).first, 'RS1 | Bremen-Farge | in 5 Min.');
  });

  // ---- the way there ----

  final busy = [
    leaves(at(1), '6', 'Universität', late: 0), leaves(at(4), '6', 'Flughafen', late: 0), leaves(at(5), '24', 'Rablinghausen', isCancelled: true), //
    leaves(at(6), '24', 'Neue Vahr-Nord', isCancelled: true), leaves(at(8), '6', 'Riensberg', late: 0), leaves(at(9), '6', 'Universität', late: 0),
  ];

  testMirror('who needs six minutes sees what is too close dim, and the first one in reach first', (tester) async {
    await hang(tester, busy, walkMinutes: 6);
    expect(departureRows(tester).map((row) => row.split(' | ')[1]), ['Flughafen', 'Neue Vahr-Nord', 'Riensberg', 'Universität'], reason: 'only the last one that is missed');
    final accent = Theme.of(tester.element(departuresTile)).iconTheme.color;
    Color? colorOf(String text) => departureText(tester, text).style!.color;
    expect([colorOf('Riensberg'), colorOf('in 8 Min.')], [accent, accent], reason: 'the one before is cancelled');
    expect([colorOf('Universität'), colorOf('Flughafen')], everyElement(isNot(accent)));
    expect(colorOf('Flughafen')!.computeLuminance(), lessThan(colorOf('Universität')!.computeLuminance() / 2));

    await passMinutes(tester, 2);
    expect(departureRows(tester).first, '6 | Flughafen | in 2 Min.');
    expect(colorOf('in 6 Min.'), accent, reason: 'six minutes are enough');
    await passMinutes(tester, 1);
    expect(departureRows(tester).first, '6 | Riensberg | in 5 Min.');
    expect(colorOf('in 6 Min.'), accent, reason: 'now it is the one after');
  });

  testMirror('a low part has no room for what is missed, unless there is nothing else', (tester) async {
    await hang(tester, busy, walkMinutes: 6, h: 4);
    expect(departureRows(tester).map((row) => row.split(' | ')[1]), ['Neue Vahr-Nord', 'Riensberg', 'Universität']);
    await hang(tester, busy.take(2).toList(), walkMinutes: 6, h: 4);
    expect(departureRows(tester), ['6 | Flughafen | in 4 Min.']);
  });

  testMirror('without a way everything is in reach, and nothing stands out', (tester) async {
    await hang(tester, busy);
    expect(departureRows(tester), hasLength(6));
    final accent = Theme.of(tester.element(departuresTile)).iconTheme.color;
    expect(tester.widgetList<Text>(find.descendant(of: departuresTile, matching: find.byType(Text))).where((text) => text.style!.color == accent), isEmpty);
  });

  // ---- between two answers ----

  testMirror('the minutes go down by the clock of the mirror, and what has left goes', (tester) async {
    final backend = await hang(tester, [leaves(at(2), '6', 'Universität', late: 0), leaves(at(4), '6', 'Flughafen', late: 0)], start: at(0).add(const Duration(seconds: 40)));
    expect(departureRows(tester), ['6 | Universität | in 2 Min.', '6 | Flughafen | in 4 Min.']);
    await tester.pump(const Duration(seconds: 18));
    expect(departureRows(tester).first, '6 | Universität | in 2 Min.');
    await tester.pump(const Duration(seconds: 2));
    expect(departureRows(tester).first, '6 | Universität | in 1 Min.');
    await passMinutes(tester, 1);
    expect(departureRows(tester), ['6 | Universität | jetzt', '6 | Flughafen | in 2 Min.']);
    await passMinutes(tester, 1);
    expect(departureRows(tester), ['6 | Flughafen | in 1 Min.']);
    expect(backend.questions, hasLength(1));
  });

  testMirror('it asks again when the backend can know more, and shows it when the next minute begins', (tester) async {
    final backend = await hang(tester, boardOf(now, [leaves(at(20), '6', 'Universität', late: 0)], nextIn: 90));
    await tester.pump(const Duration(seconds: 89));
    expect(backend.questions, hasLength(1));
    backend.board = (_) => boardOf(at(1), [leaves(at(20), '6', 'Universität', late: 3)]);
    await tester.pump(const Duration(seconds: 3));
    await tester.pump();
    expect(backend.questions, hasLength(2));
    expect(departureRows(tester), ['6 | Universität | in 19 Min.'], reason: 'two pictures in one minute are one too many');
    await tester.pump(const Duration(seconds: 28));
    await tester.pump();
    expect(departureRows(tester), ['6 | Universität | +3 | in 21 Min.']);
  });

  testMirror('over midnight', (tester) async {
    final evening = DateTime(2026, 3, 18, 23, 50);
    await hang(tester, [for (final minutes in [5, 15, 75]) leaves(evening.add(Duration(minutes: minutes)), 'N6', 'Universität', late: 0)], start: evening);
    expect(departureRows(tester).map((row) => row.split(' | ').last), ['in 5 Min.', 'in 15 Min.', '01:05']);
    await passMinutes(tester, 12);
    expect(departureRows(tester).map((row) => row.split(' | ').last), ['in 3 Min.', '01:05']);
    await passMinutes(tester, 4);
    expect(departureRows(tester).map((row) => row.split(' | ').last), ['in 59 Min.']);
  });

  // ---- without news ----

  testMirror('old values stay and say from when they are, until the last one has left', (tester) async {
    final rows = [for (final minutes in [5, 25, 31]) leaves(at(minutes), '6', 'Universität', late: 0)];
    final backend = await hang(tester, rows);
    expect(find.text('Stand 07:02'), findsNothing);
    backend.board = (_) => boardOf(now, rows, isOld: true, nextIn: 60);
    await passMinutes(tester, 20);
    expect(find.text('Stand 07:02'), findsOneWidget, reason: 'the backend hears nothing from Transitous');
    expect(departureRows(tester).last, '6 | Universität | in 11 Min.');

    backend.isAway = true;
    await passMinutes(tester, 7);
    expect([find.text('Stand 07:02').evaluate().length, departureRows(tester).last], [1, '6 | Universität | in 4 Min.'], reason: 'and the mirror nothing from the backend');
    await passMinutes(tester, 5);
    expect(readDepartures(tester), ['Keine Verbindung'], reason: 'nobody knows what leaves now');

    backend.isAway = false;
    backend.board = (_) => boardOf(at(33), [leaves(at(40), '6', 'Flughafen', late: 0)]);
    await passMinutes(tester, 2);
    expect(departureRows(tester), ['6 | Flughafen | in 6 Min.']);
    expect(find.text('Stand 07:02'), findsNothing);
  });

  testMirror('no connection, nothing that leaves and no stop have a sentence each', (tester) async {
    for (final (locale, silent, none, noStop) in [
      ('de', 'Keine Verbindung', 'Keine Abfahrten in den nächsten Stunden', 'Noch keine Haltestelle gewählt'),
      ('en', 'No connection', 'No departures in the next hours', 'No stop chosen yet'),
    ]) {
      await hang(tester, null, locale: locale);
      expect(readDepartures(tester), [silent]);
      await hang(tester, <Map<String, dynamic>>[], locale: locale);
      expect(readDepartures(tester), [none]);
      final backend = await hang(tester, busy, parts: [departuresPart(12, 8, stop: null)], locale: locale);
      expect([readDepartures(tester), backend.questions], [[noStop], isEmpty]);
    }
  });

  testMirror('the first answer is there at once, not with the next minute', (tester) async {
    final backend = await hang(tester, null);
    backend.board = (_) => boardOf(now, busy);
    await tester.pump(const Duration(seconds: 16));
    await tester.pump();
    expect(departureRows(tester), hasLength(6));
  });

  testMirror('settings that nobody can read are a part without a stop', (tester) async {
    for (final config in [
      <String, dynamic>{}, {'stop': 'Am Stern'}, {'stop': {...amStern, 'lat': null}}, {'stop': {...amStern, 'name': ' '}}, //
    ]) {
      final backend = await hang(tester, busy, parts: [{...departuresPart(12, 8), 'config': config}]);
      expect([readDepartures(tester), backend.questions], [['Noch keine Haltestelle gewählt'], isEmpty]);
      expect(tester.takeException(), null);
    }
  });

  // ---- several parts ----

  testMirror('two parts with one stop ask once, and another direction is another question', (tester) async {
    final toTown = [{'id': '6', 'to': ['Flughafen']}];
    final backend = await hang(tester, busy, parts: [departuresPart(12, 8), departuresPart(12, 8, y: 8, walkMinutes: 5), departuresPart(12, 8, y: 16, lines: toTown)]);
    expect(departuresTile, findsNWidgets(3));
    expect(backend.questions.map((question) => question['lines']), unorderedEquals([isEmpty, toTown]));
    expect(backend.questions.every((question) => question.keys.toSet().containsAll({'stop', 'lines'}) && question.length == 2), isTrue, reason: 'how far they have to walk is nobody\'s business');
  });

  // ---- standing still ----

  testMirror('it is drawn at most once a minute, also with new answers', (tester) async {
    const second = Duration(seconds: 1);
    Future<int> picturesOf(List<Map<String, dynamic>> parts) async {
      final backend = await hang(tester, null, parts: parts, start: now.add(const Duration(seconds: 20)));
      var answers = 0;
      backend.board = (_) => boardOf(now, [for (var minutes = 3; minutes < 90; minutes += 4) leaves(at(minutes), '6', 'Universität', late: answers++ % 3)], nextIn: 37);
      // A check of Riverpod that costs a picture with each answer, and that the real mirror does not have.
      // ignore: invalid_use_of_internal_member
      debugCanModifyProviders = null;
      await countPictures(tester, const Duration(seconds: 30));
      return countPictures(tester, const Duration(minutes: 30), refresh: second);
    }

    final without = await picturesOf([]); // the mirror itself hears from the backend each minute
    await takeDown(tester);
    final parts = [departuresPart(12, 8, walkMinutes: 5), departuresPart(12, 8, y: 8, lines: [{'id': '6', 'to': <String>[]}])];
    expect(await picturesOf(parts) - without, inInclusiveRange(25, 30));
  });

  testMirror('while nothing changes nobody draws anything for it', (tester) async {
    Future<int> picturesOf(List<Map<String, dynamic>> parts) async {
      await hang(tester, [leaves(at(4 * 60), '6', 'Universität')], parts: parts);
      // ignore: invalid_use_of_internal_member
      debugCanModifyProviders = null;
      await countPictures(tester, const Duration(seconds: 3));
      return countPictures(tester, const Duration(minutes: 30), refresh: const Duration(seconds: 1));
    }

    final without = await picturesOf([]);
    await takeDown(tester);
    expect(await picturesOf([departuresPart(12, 8)]), without);
  });

  // ---- room ----

  /// Everything lies in its place, no text lies on another one, and none is smaller than what can be read from two metres.
  void expectReadable(WidgetTester tester, String reason) {
    expect(tester.takeException(), null, reason: reason);
    final box = tester.getRect(departuresTile).inflate(0.5);
    final places = <Rect>[];
    for (final element in find.descendant(of: departuresTile, matching: find.byType(Text)).evaluate()) {
      final text = element.widget as Text, place = tester.getRect(find.byWidget(text));
      if (text.data!.isEmpty) continue;
      expect(box.contains(place.topLeft) && box.contains(place.bottomRight), isTrue, reason: '$reason: ${text.data} at $place outside of $box');
      if (!text.data!.startsWith(RegExp('Stand |Data from '))) expect(text.style!.fontSize, greaterThanOrEqualTo(16.9), reason: '$reason: ${text.data}');
      for (final other in places) {
        expect(place.deflate(0.5).overlaps(other), isFalse, reason: '$reason: ${text.data} at $place lies on a text at $other');
      }
      places.add(place);
    }
  }

  const longEnd = 'Osterholz-Scharmbeck Bahnhof (Bus) über Ritterhude und Lesum';
  for (final size in [portrait, landscape]) {
    final isUpright = size == portrait;
    // From the smallest one on that the settings page makes.
    final places = isUpright ? [(8, 4), (8, 6), (8, 24), (12, 4), (12, 8), (24, 4), (24, 12), (24, 48)] : [(6, 3), (6, 6), (6, 20), (10, 3), (10, 6), (15, 4), (30, 3), (30, 20)];
    testMirror('every place has at least three rows, and the minutes are never cut, ${isUpright ? 'upright' : 'sideways'}', (tester) async {
      final rows = [
        leaves(at(1), '6', 'Universität', late: 0), leaves(at(2), 'RS1', longEnd, late: 14, platform: '10a'), leaves(at(19), 'Schnellbus 630', 'WWWWWWWWWWWWWWWWWWWW', isCancelled: true), //
        leaves(at(48), '24', 'Neue Vahr-Nord'), leaves(at(49), '6', longEnd, late: 109), for (var minutes = 170; minutes < 300; minutes += 10) leaves(at(minutes), 'ICE', 'Hamburg-Altona', late: 0),
      ];
      for (final (w, h) in places) {
        for (final fontSize in [8, 16, 18, 32, 64]) {
          for (final (timeFormat, locale) in [('24h', 'de'), ('12h', 'en')]) {
            for (final (gap, align) in [(8, 'stretch'), (24, 'center')]) {
              for (final isOld in [false, true]) {
                await hang(tester, boardOf(now, rows, isOld: isOld), parts: [departuresPart(w, h, walkMinutes: 5, align: align)], size: size, fontSize: fontSize, timeFormat: timeFormat, locale: locale, gap: gap);
                final reason = '$w x $h, letters of $fontSize, $timeFormat, gap $gap, $align${isOld ? ', old' : ''}';
                expectReadable(tester, reason);
                final shown = departureRows(tester).where((row) => row.contains(' | ')).toList();
                expect(shown.length, greaterThanOrEqualTo(isOld || gap > 8 ? 2 : 3), reason: '$reason: $shown');
                for (final row in find.descendant(of: departuresTile, matching: find.byType(Row)).evaluate()) {
                  final texts = tester.widgetList<Text>(find.descendant(of: find.byWidget(row.widget), matching: find.byType(Text))).toList();
                  for (final text in texts.skip(2)) {
                    final painter = TextPainter(text: TextSpan(text: text.data, style: text.style), textDirection: TextDirection.ltr)..layout();
                    expect(tester.getSize(find.byWidget(text)).width + 0.5, greaterThanOrEqualTo(painter.width), reason: '$reason: ${text.data} is cut');
                    painter.dispose();
                  }
                }
              }
            }
          }
        }
      }
    });
  }

  for (final h in [4, 5, 6]) {
    testMirror('at Christmas a place of $h rows gets lower, and the next one stays', (tester) async {
      final christmas = DateTime(2026, 12, 24, 14, 24);
      final backend = BoardBackend((_) => boardOf(christmas, [for (var minutes = 3; minutes < 60; minutes += 5) leaves(christmas.add(Duration(minutes: minutes)), '6', 'Universität', late: 0)]));
      await pumpMirror(tester, backend, config: {...mirrorWith([departuresPart(8, h, y: 48 - h)]), 'festive': {'christmas': {'enabled': true}}}, size: portrait, clock: clockFrom(tester, christmas));
      expect(tester.takeException(), null);
      expect(departureRows(tester).first, '6 | Universität | in 3 Min.');
    });
  }

  testMirror('it takes turns with other parts, and is there at once when it comes round again', (tester) async {
    final backend = await hang(tester, busy, parts: [
      {
        'type': 'module_rotator', 'x': 0, 'y': 0, 'w': 12, 'h': 8, //
        'config': {
          'rotationSeconds': 5,
          'modules': [
            departuresPart(12, 8),
            {'type': 'clock'},
          ],
        },
      },
    ]);
    expect(departureRows(tester), isNotEmpty);
    await countPictures(tester, const Duration(seconds: 7));
    expect(departuresTile, findsNothing);
    await countPictures(tester, const Duration(seconds: 5));
    expect(departureRows(tester), isNotEmpty);
    expect(backend.questions, hasLength(1));
  });
}
