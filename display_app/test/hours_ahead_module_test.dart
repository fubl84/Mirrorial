import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
// ignore: implementation_imports, invalid_use_of_internal_member
import 'package:flutter_riverpod/src/internals.dart' show debugCanModifyProviders;
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/widgets/modules/hours_ahead_module.dart';
import 'package:mirrorial_display/widgets/weather_glyph.dart';

import 'support/display.dart';
import 'support/hours.dart';
import 'support/layouts.dart';

void main() {
  setUpAll(prepareDisplay);

  final day = DateTime(2026, 3, 18);
  DateTime at(int hour, [int minute = 0]) => DateTime(2026, 3, 18, hour, minute);
  final afternoon = at(14, 24);
  // From 14:00 on, for a whole day.
  const dayOfRain = <(String, num, int?)>[
    ('cloudy', 7, 5), ('cloudy', 8, 20), ('rain', 6, 70), ('rain', 5, 85), ('storm', 4, 60), ('cloudy', 3, 49), ('cloudy', 2, 10), ('clear', 1, 0), ('clear', 0, 0), ('fog', -1, null), ('clear', -12, 0), ('snow', -3, 100), //
    ...[('snow', -3, 50), ('cloudy', -2, 0), ('cloudy', -2, 0), ('cloudy', -1, 0), ('cloudy', 0, 0), ('cloudy', 1, 0), ('cloudy', 2, 0), ('cloudy', 3, 0), ('cloudy', 4, 0), ('cloudy', 5, 0), ('cloudy', 6, 0), ('cloudy', 7, 0)],
  ];
  final rain = weatherFrom(afternoon, dayOfRain);

  Future<HoursBackend> hang(WidgetTester tester, {Map<String, dynamic>? weather, List<Map<String, dynamic>> events = const [], Map<String, dynamic>? config, Size size = portrait, DateTime? now}) async {
    final backend = HoursBackend(weather: weather, events: events);
    await pumpMirror(tester, backend, config: config ?? hoursOnly(24, 8), size: size, clock: clockFrom(tester, now ?? afternoon));
    return backend;
  }

  double leftOf(WidgetTester tester, String text) => tester.getRect(inHours(text).first).left;
  Rect stripOf(WidgetTester tester) => tester.getRect(find.byType(HoursAheadModule));

  // ---- hours ----

  testMirror('it begins with the hour that runs now, and each hour has its weather', (tester) async {
    await hang(tester, weather: rain, config: hoursOnly(12, 8));
    expect(columnsOf(tester), ['14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00']);
    expect(readHours(tester).take(9), ['14:00', '7°', '15:00', '8°', '16:00', '6°', '70 %', '17:00', '5°']);
    expect([for (final symbol in tester.widgetList<StaticWeatherGlyph>(find.byType(StaticWeatherGlyph))) symbol.kind], ['cloudy', 'cloudy', 'rain', 'rain', 'storm', 'cloudy', 'cloudy']);
  });

  testMirror('the chance of rain only stands where rain is likely', (tester) async {
    await hang(tester, weather: rain);
    expect(readHours(tester).where((text) => text.endsWith('%')), ['70 %', '85 %', '60 %', '100 %']);
  });

  testMirror('now it is as warm as the weather part says, and with old weather as warm as it was to be', (tester) async {
    await hang(tester, weather: weatherFrom(afternoon, dayOfRain, now: ('clear', 11.4)));
    expect(readHours(tester).take(2), ['14:00', '11°']);
    await hang(tester, weather: weatherFrom(at(11, 10), dayOfRain, now: ('clear', 11.4), isOld: true));
    expect(readHours(tester).skip(1).take(2), ['14:00', '5°']);
  });

  testMirror('at the full hour it moves on', (tester) async {
    await hang(tester, weather: rain, now: at(14, 59));
    expect(columnsOf(tester).first, '14:00');
    await tester.pump(const Duration(seconds: 59));
    await tester.pump();
    expect(columnsOf(tester).first, '14:00');
    await tester.pump(const Duration(seconds: 1));
    await tester.pump();
    expect(columnsOf(tester).take(2), ['15:00', '16:00']);
    expect(readHours(tester)[1], '7°', reason: 'the answer of half an hour ago is what the weather part still shows');
  });

  testMirror('when the day ends, the first hour of the next one has its name and a line', (tester) async {
    for (final (locale, name) in [('de', 'Do.'), ('en', 'Thu')]) {
      await hang(tester, weather: rain, now: at(20, 5), config: hoursOnly(24, 8, locale: locale, align: 'start'));
      expect(columnsOf(tester), ['20:00', '21:00', '22:00', '23:00', name, '01:00', '02:00', '03:00', '04:00', '05:00', '06:00', '07:00']);
      expect(leftOf(tester, name) - tester.getRect(midnightLine).left, inInclusiveRange(1, 10));
    }
    await hang(tester, weather: rain, now: DateTime(2026, 3, 19, 0, 10));
    expect(columnsOf(tester).first, '00:00', reason: 'the day has begun already');
  });

  testMirror('with a clock of twelve hours', (tester) async {
    await hang(tester, weather: rain, now: at(10, 5), config: hoursOnly(24, 8, timeFormat: '12h'));
    expect(columnsOf(tester).take(4), ['10 AM', '11 AM', '12 PM', '1 PM']);
  });

  testMirror('with large letters a column stands for more hours, with the worst of their weather', (tester) async {
    await hang(tester, weather: rain, config: hoursOnly(24, 20, fontSize: 64, align: 'start'), events: [timed('Kino', at(20), at(22))]);
    expect(columnsOf(tester), ['14:00', '17:00', '20:00', '23:00']);
    expect(readHours(tester).take(9), ['14:00', '7°', '70 %', '17:00', '5°', '85 %', '20:00', '2°', '23:00']);
    expect([for (final symbol in tester.widgetList<StaticWeatherGlyph>(find.byType(StaticWeatherGlyph))) symbol.kind], ['rain', 'storm', 'cloudy', 'snow']);
    expect(tester.getRect(barOf('#38bdf8')).left, moreOrLessEquals(leftOf(tester, '20:00'), epsilon: 1));
    await hang(tester, weather: rain, config: hoursOnly(24, 20, fontSize: 64), now: at(16, 5));
    expect(columnsOf(tester), ['16:00', '19:00', '22:00', 'Do.'], reason: 'midnight is inside of a column');
  });

  // ---- entries ----

  testMirror('a line goes from the start of an entry to its end', (tester) async {
    await hang(tester, weather: rain, config: hoursOnly(24, 8, align: 'start'), events: [timed('Schwimmen Mia', at(16), at(18))]);
    final bar = tester.getRect(barOf('#38bdf8'));
    expect([bar.left, tester.getRect(inHours('Schwimmen Mia')).left], everyElement(moreOrLessEquals(leftOf(tester, '16:00'), epsilon: 0.5)));
    expect(leftOf(tester, '18:00') - bar.right, inInclusiveRange(1, 8), reason: 'a little room before the next one');
  });

  testMirror('what began before or goes on after these hours ends at the edges and fades out there', (tester) async {
    await hang(tester, weather: rain, events: [
      timed('Homeoffice', at(9), at(15), color: '#111111'),
      timed('Nachtdienst', at(22), at(32), color: '#222222'),
      timed('Reise', DateTime(2026, 3, 16, 9), DateTime(2026, 3, 20, 18), color: '#333333'),
      timed('Frühstück', at(8), at(9)),
      timed('Bis eben', at(13), at(14)),
      timed('Morgen früh', at(26), at(27)),
    ]);
    final strip = stripOf(tester);
    List<bool> fades(String color) {
      final colors = ((tester.widget<DecoratedBox>(barOf(color)).decoration as BoxDecoration).gradient! as LinearGradient).colors;
      return [colors.first.a == 0, colors.last.a == 0];
    }

    expect([tester.getRect(barOf('#111111')).left, tester.getRect(barOf('#333333')).left], [strip.left, strip.left]);
    expect([tester.getRect(barOf('#222222')).right, tester.getRect(barOf('#333333')).right], everyElement(moreOrLessEquals(strip.right, epsilon: 5)));
    expect([fades('#111111'), fades('#222222'), fades('#333333')], [[true, false], [false, true], [true, true]]);
    for (final other in ['Frühstück', 'Bis eben', 'Morgen früh']) {
      expect(inHours(other), findsNothing, reason: other);
    }
    expect(find.textContaining('weitere'), findsNothing, reason: 'they are not in these hours, so they do not lack room');
  });

  testMirror('an entry for the whole day has no place here, one without a length has', (tester) async {
    await hang(tester, weather: rain, events: [timed('Osterferien', day, at(24), isAllDay: true), timed('Tabletten Ben', at(17), at(17))]);
    expect(inHours('Osterferien'), findsNothing);
    expect(tester.getRect(barOf('#38bdf8')).size.shortestSide, greaterThan(3));
  });

  testMirror('entries at the same time are in rows below each other, and one after the other in the same row', (tester) async {
    await hang(tester, weather: rain, events: [
      timed('Zahnarzt', at(14, 30), at(16), color: '#111111'),
      timed('Turnen', at(15), at(16, 30), color: '#222222'),
      timed('Kino', at(18), at(20), color: '#333333'),
    ]);
    final [first, second, third] = [for (final color in ['#111111', '#222222', '#333333']) tester.getRect(barOf(color))];
    expect(second.top, greaterThan(first.bottom));
    expect(third.top, first.top);
  });

  testMirror('at the right edge the title moves to the left and stays whole', (tester) async {
    await hang(tester, weather: rain, config: hoursOnly(12, 8), events: [timed('Elternabend 3b', at(20, 30), at(22))]);
    final title = inHours('Elternabend 3b');
    expect(tester.getRect(title).right, moreOrLessEquals(stripOf(tester).right, epsilon: 0.5));
    expect(tester.renderObject<RenderParagraph>(title).didExceedMaxLines, isFalse);
  });

  testMirror('what has no room is counted', (tester) async {
    final events = [for (var index = 0; index < 9; index += 1) timed('Termin $index', at(14, 5 * index), at(17))];
    for (final (h, shown) in [(4, 1), (5, 1), (8, 3), (12, 7), (20, 9)]) {
      await hang(tester, weather: rain, events: events, config: hoursOnly(12, h));
      expect(readHours(tester).where((text) => text.startsWith('Termin')).length, shown, reason: 'height $h');
      expect(find.text('+${9 - shown} weitere'), shown == 9 ? findsNothing : findsOneWidget, reason: 'height $h');
    }
  });

  testMirror('a low place leaves the entries out, and still says how many there are', (tester) async {
    await hang(tester, weather: rain, events: [timed('Kino', at(18), at(20)), timed('Turnen', at(15), at(16))], config: hoursOnly(12, 3, gap: 12));
    expect(readHours(tester).last, '2 Termine');
    expect(columnsOf(tester).first, '14:00');
    await hang(tester, weather: rain, events: [timed('Kino', at(18), at(20))], config: hoursOnly(12, 3, gap: 12, locale: 'en'));
    expect(readHours(tester).last, '1 event');
  });

  // ---- what is missing ----

  testMirror('without weather there are the entries, without entries the weather', (tester) async {
    await hang(tester, events: [timed('Kino', at(18), at(20))]);
    expect(readHours(tester).where((text) => !text.endsWith(':00')), ['Do.', 'Kino']);
    await hang(tester, weather: rain);
    expect(readHours(tester), containsAll(['14:00', '7°']));
    expect(find.byType(StaticWeatherGlyph), findsNWidgets(12));
  });

  testMirror('a weather service that knows no hours is like none', (tester) async {
    await hang(tester, weather: weatherFrom(afternoon, dayOfRain)..['hours'] = [], events: [timed('Kino', at(18), at(20))]);
    expect(readHours(tester).where((text) => text.contains('°')), isEmpty);
    expect(inHours('Kino'), findsOneWidget);
  });

  testMirror('without both it says so in one sentence, in the smallest place and in the largest letters', (tester) async {
    for (final (locale, sentence) in [('de', 'Keine Termine in den nächsten Stunden'), ('en', 'No events in the next hours')]) {
      for (final fontSize in [8, 16, 64]) {
        for (final events in [<Map<String, dynamic>>[], [timed('Zu spät für diese Breite', at(23), at(24))]]) {
          await hang(tester, events: events, config: hoursOnly(6, 4, locale: locale, fontSize: fontSize));
          expect(readHours(tester), [sentence]);
          expect(stripOf(tester).contains(tester.getBottomRight(find.byType(Text)) - const Offset(1, 1)), isTrue, reason: '$locale $fontSize');
          expect(tester.takeException(), null);
        }
      }
    }
  });

  testMirror('a backend that has never answered is no empty calendar', (tester) async {
    final backend = HoursBackend(weather: rain, events: [timed('Kino', at(18), at(20))])..isAway = true;
    await pumpMirror(tester, backend, config: hoursOnly(12, 8), size: portrait, clock: clockFrom(tester, afternoon));
    expect(readHours(tester), ['Keine Verbindung']);
    backend.isAway = false;
    await tester.pump(const Duration(seconds: 61));
    await tester.pump();
    expect(readHours(tester), containsAll(['14:00', '7°', 'Kino']));
  });

  testMirror('old values stay and say from when they are', (tester) async {
    await hang(tester, weather: weatherFrom(at(11, 10), dayOfRain, isOld: true), events: [timed('Kino', at(18), at(20))]);
    expect(readHours(tester), containsAll(['Stand 11:10', '14:00', 'Kino']));

    final print = debugPrint;
    debugPrint = (_, {wrapWidth}) {}; // each question without an answer is a line
    final backend = await hang(tester, weather: rain, events: [timed('Kino', at(18), at(20))]);
    backend.isAway = true;
    for (var minute = 0; minute < 40; minute += 1) {
      await tester.pump(const Duration(minutes: 1));
    }
    expect(columnsOf(tester).first, '15:00');
    expect(readHours(tester), containsAll(['Stand 14:24', 'Kino', '6°']));
    backend.isAway = false;
    for (var minute = 0; minute < 11; minute += 1) {
      await tester.pump(const Duration(minutes: 1));
    }
    expect(find.textContaining('Stand'), findsNothing);
    debugPrint = print;
  });

  // ---- the town ----

  testMirror('the town is that of the first weather part, and it has its name when there are several', (tester) async {
    const luebeck = {'displayName': 'Oma', 'location': 'Lübeck', 'lat': 53.8689, 'lon': 10.6873};
    const nowhere = {'displayName': '', 'location': '', 'lat': null, 'lon': null};
    Future<void> on(List<Map<String, dynamic>> towns, {int h = 8}) async {
      final backend = HoursBackend(events: [timed('Kino', at(18), at(20))])
        ..weather = (question) => weatherFrom(afternoon, [for (final (kind, temp, rain) in dayOfRain) (kind, question.contains('53.8689') ? temp + 20 : temp, rain)]);
      await pumpMirror(tester, backend, config: hoursOnly(12, h, towns: towns), size: portrait, clock: clockFrom(tester, afternoon));
    }

    await on([bremen, bremen]);
    expect(readHours(tester).take(2), ['14:00', '7°']);
    await on([nowhere, luebeck, bremen]);
    expect(readHours(tester).take(3), ['Oma', '14:00', '27°']);
    await on([nowhere, luebeck, bremen], h: 4);
    expect(readHours(tester), isNot(contains('Oma')), reason: 'the entries need the room more');
    expect(inHours('Kino'), findsOneWidget);
    await on([]);
    expect(readHours(tester).where((text) => text.contains('°')), isEmpty);
  });

  // ---- standing still ----

  testMirror('between two hours nobody draws anything for it, and at the full hour once', (tester) async {
    const second = Duration(seconds: 1);
    Future<int> picturesOf(Map<String, dynamic> config, Duration time) async {
      final backend = await hang(tester, weather: rain, events: [timed('Kino', at(18), at(20)), timed('Elternabend in der Aula mit allen Klassen', at(18), at(19))], config: config, now: at(14, 1));
      backend.patience = const Duration(seconds: 7);
      // A check of Riverpod that costs a picture with each answer, and that the real mirror does not have.
      // ignore: invalid_use_of_internal_member
      debugCanModifyProviders = null;
      await countPictures(tester, const Duration(seconds: 3));
      return countPictures(tester, time, refresh: second);
    }

    final empty = hoursOnly(12, 8);
    ((empty['gridLayouts'] as Map)['portrait'] as Map)['modules'] = <Map<String, dynamic>>[];
    // The mirror itself needs one each minute, when it hears from the backend. The calendars answer every five minutes and the
    // weather every ten.
    final without = await picturesOf(empty, const Duration(minutes: 57));
    await takeDown(tester);
    expect(await picturesOf(hoursOnly(12, 8), const Duration(minutes: 57)), without);
    expect(await countPictures(tester, const Duration(seconds: 119), refresh: second), inInclusiveRange(2, 4));
    expect(columnsOf(tester).first, '15:00');
  });

  testMirror('a new entry is there with the next answer', (tester) async {
    final backend = await hang(tester, weather: rain, events: [timed('Kino', at(18), at(20))]);
    backend.events = [timed('Oper', at(18), at(20))];
    await tester.pump(const Duration(minutes: 5, seconds: 1));
    await tester.pump();
    expect([inHours('Kino').evaluate().length, inHours('Oper').evaluate().length], [0, 1]);
  });

  // ---- room ----

  /// Everything of the module lies in its place, no text lies on another one, and none is smaller than what can be read from two
  /// metres.
  void expectReadable(WidgetTester tester, String reason) {
    expect(tester.takeException(), null, reason: reason);
    final box = stripOf(tester).inflate(0.5);
    final texts = find.descendant(of: find.byType(HoursAheadModule), matching: find.byType(Text)).evaluate().toList();
    final places = <Rect>[];
    for (final element in texts) {
      final text = element.widget as Text, place = tester.getRect(find.byWidget(text));
      expect(box.contains(place.topLeft) && box.contains(place.bottomRight), isTrue, reason: '$reason: ${text.data} at $place outside of $box');
      expect(text.style!.fontSize, greaterThanOrEqualTo(16.9), reason: '$reason: ${text.data}');
      for (final other in places) {
        expect(place.deflate(0.5).overlaps(other), isFalse, reason: '$reason: ${text.data} at $place lies on a text at $other');
      }
      places.add(place);
    }
    for (final element in find.byType(StaticWeatherGlyph).evaluate()) {
      final place = tester.getRect(find.byWidget(element.widget));
      expect(box.contains(place.topLeft) && box.contains(place.bottomRight), isTrue, reason: '$reason: a symbol at $place');
    }
  }

  int countedIn(WidgetTester tester) => readHours(tester)
      .map((text) => RegExp(r'^\+?(\d+) (weitere|Termine?)$').firstMatch(text)?[1])
      .nonNulls
      .fold(0, (sum, count) => sum + int.parse(count));

  const long = ['Elternabend in der Aula mit allen Klassen des Jahrgangs', 'Donaudampfschifffahrtsgesellschaftsversammlung', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW'];

  for (final isUpright in [true, false]) {
    final size = isUpright ? portrait : landscape;
    final places = isUpright ? [(6, 4), (6, 8), (6, 24), (8, 5), (12, 4), (12, 8), (12, 16), (24, 4), (24, 7), (24, 48)] : [(5, 3), (5, 6), (5, 20), (7, 4), (10, 3), (10, 6), (15, 5), (30, 3), (30, 6), (30, 20)];

    testMirror('every place has at least four hours, and every entry of them is there or counted, ${isUpright ? 'upright' : 'sideways'}', (tester) async {
      final events = [
        timed('Zahnarzt Mia', at(14, 30), at(15, 15)), timed('Schwimmen Ben', at(15), at(16)), timed('Einkaufen', at(15, 15), at(15, 45)), //
        timed('Fußball', at(17), at(18, 30)), timed('Abendessen bei Lena', at(17, 45), at(26)),
      ];
      for (final (w, h) in places) {
        for (final fontSize in [8, 16, 18, 32, 64]) {
          for (final timeFormat in ['24h', '12h']) {
            await hang(tester, weather: rain, events: events, config: hoursOnly(w, h, isUpright: isUpright, fontSize: fontSize, timeFormat: timeFormat), size: size);
            final reason = '$w x $h, letters of $fontSize, $timeFormat';
            expectReadable(tester, reason);
            final columns = columnsOf(tester);
            int hourOf(String label) => (int.parse(label.split(RegExp('[: ]')).first) % 12) + (label.endsWith('PM') || int.parse(label.split(RegExp('[: ]')).first) > 12 ? 12 : 0);
            final hours = columns.length * (hourOf(columns[1]) - hourOf(columns[0]));
            expect(hours, inInclusiveRange(4, 12), reason: '$reason: $columns');
            final inTheseHours = events.where((event) => DateTime.parse('${event['start']}').isBefore(at(14 + hours))).length;
            expect(find.byWidgetPredicate((widget) => widget is DecoratedBox && switch (widget.decoration) { BoxDecoration(gradient: LinearGradient()) => true, _ => false }).evaluate().length + countedIn(tester), inTheseHours, reason: reason);
            expect(readHours(tester).where((text) => text.startsWith('Zahnarzt')), hasLength(1), reason: '$reason: the next one is there with its name');
          }
        }
      }
    });

    testMirror('long titles stay in every place, ${isUpright ? 'upright' : 'sideways'}', (tester) async {
      for (final (w, h) in places) {
        for (final (gap, fontSize) in [(8, 16), (24, 16), (24, 64)]) {
          for (final align in ['stretch', 'center', 'end']) {
            await hang(tester, weather: rain, events: [for (final (index, title) in long.indexed) timed(title, at(14 + index), at(16 + index))],
                config: hoursOnly(w, h, isUpright: isUpright, fontSize: fontSize, gap: gap, align: align, towns: [bremen, {...bremen, 'displayName': long.first, 'lat': 54}]), size: size);
            expectReadable(tester, '$w x $h, gap $gap, $align, letters of $fontSize');
          }
        }
      }
    });
  }

  for (final h in [4, 5, 6]) {
    testMirror('at Christmas a place of $h rows gets lower, and nothing is dropped in silence', (tester) async {
      final config = {...hoursOnly(6, h), 'festive': {'christmas': {'enabled': true}}};
      ((((config['gridLayouts'] as Map)['portrait'] as Map)['modules'] as List).single as Map)['y'] = 48 - h;
      final christmas = DateTime(2026, 12, 24, 14, 24);
      await hang(tester, weather: weatherFrom(christmas, dayOfRain), events: [for (var index = 0; index < 3; index += 1) timed('Termin $index', christmas, DateTime(2026, 12, 24, 16))], config: config, now: christmas);
      expect(tester.takeException(), null);
      expect(readHours(tester).where((text) => text.startsWith('Termin ')).length + countedIn(tester), 3);
    });
  }

  testMirror('it takes turns with other parts', (tester) async {
    final config = hoursOnly(12, 8);
    ((config['gridLayouts'] as Map)['portrait'] as Map)['modules'] = [
      {
        'type': 'module_rotator', 'x': 0, 'y': 0, 'w': 12, 'h': 8, //
        'config': {
          'rotationSeconds': 5,
          'modules': [
            {'type': 'clock'},
            {'type': 'hours_ahead'},
          ],
        },
      },
    ];
    await hang(tester, weather: rain, events: [timed('Kino', at(18), at(20))], config: config);
    expect(find.text('Kino'), findsNothing);
    await countPictures(tester, const Duration(seconds: 7));
    expect(find.text('Kino'), findsOneWidget);
  });
}
