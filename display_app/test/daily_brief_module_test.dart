import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/main.dart';
import 'package:mirrorial_display/widgets/flex_grid.dart';
import 'package:mirrorial_display/widgets/modules/daily_brief_module.dart';

import 'support/display.dart';

const wide = Size(1080, 600);
const minute = Duration(minutes: 1);

void main() {
  setUpAll(prepareDisplay);

  final start = DateTime(2026, 3, 19, 7);
  DateTime after(int minutes) => start.add(Duration(minutes: minutes));

  List<String> textsOn(WidgetTester tester) =>
      tester.widgetList<Text>(find.descendant(of: find.byType(FlexGrid), matching: find.byType(Text))).map((text) => text.data!).toList();

  Future<void> pumpMinutes(WidgetTester tester, int minutes) async {
    for (var i = 0; i < minutes; i++) {
      await tester.pump(minute);
    }
    await tester.pump(briefFade);
    await tester.pump(briefFade);
  }

  testMirror('draws every word of the card and nothing else', (tester) async {
    final backend = FakeBackend(card: cardOf(expectedCard('2026-03-19', '07:00', 'de'), until: after(60)));
    await pumpMirror(tester, backend, config: briefOnly(), size: wide, clock: clockFrom(tester, start));
    expect(textsOn(tester), [
      '08:00', 'Heizung Wartung bis 12:00', //
      '10:00', 'Lena: Zahnarzt', 'Überschneidet sich mit Telefonat Steuerberater, 10:30 bis 11:00',
      '16:00', 'Ben abholen', 'Wer übernimmt? Jonas: Kundentermin bis 17:00\nLena: Teamtag bis 18:00',
      'Sturmböen, 12 bis 20 Uhr',
    ]);
    expect(backend.asked.single.url.queryParameters, {'locale': 'de'});
  });

  testMirror('what somebody has to act on is in the accent colour, its title and the other lines are not', (tester) async {
    final backend = FakeBackend(card: cardOf(['> 08:36 ICE 905 / Los gegen 08:00', '19:26 ICE 802 / Gleis 8'], until: after(60)));
    await pumpMirror(tester, backend, config: briefOnly(theme: {'accentColor': '#FFB347'}), size: wide, clock: clockFrom(tester, start));
    Color? colorOf(String text) => tester.widget<Text>(find.text(text)).style?.color;
    const accent = Color(0xFFFFB347);
    expect([colorOf('08:36'), colorOf('Los gegen 08:00')], [accent, accent]);
    expect([colorOf('ICE 905'), colorOf('19:26'), colorOf('Gleis 8')], everyElement(isNot(accent)));
  });

  testMirror('all texts start at the same left edge, times end at the same right edge', (tester) async {
    final backend = FakeBackend(card: cardOf(expectedCard('2026-03-19', '19:00', 'de'), until: after(60)));
    await pumpMirror(tester, backend, config: briefOnly(), size: wide, clock: clockFrom(tester, start));
    final texts = ['Restmüll rausstellen', 'Jonas: ICE 1073 nach Berlin', 'Los gegen 06:10', 'Ben: Kita-Fest', 'Kuchen mitnehmen', 'Tante Rosi hat heute Geburtstag'];
    expect(texts.map((text) => tester.getTopLeft(find.text(text)).dx).toSet(), hasLength(1));
    expect(['Abend', '06:45', '15:00'].map((text) => tester.getTopRight(find.text(text)).dx).toSet(), hasLength(1));
  });

  group('the longest texts', () {
    for (final width in [1080.0, 560.0]) {
      testMirror('the longest detail is complete in two rows at $width', (tester) async {
        final backend = FakeBackend(card: cardOf(longestDetail(), until: after(60)));
        await pumpMirror(tester, backend, config: briefOnly(), size: Size(width, 300), clock: clockFrom(tester, start));
        final detail = find.text('Wer übernimmt? Jonas: Workshop bis 18:00\nLena: Vorstellungsgespräch bis 17:00');
        expect(tester.getTopRight(detail).dx, lessThanOrEqualTo(width));
      });
    }

    testMirror('a detail that needs more than two rows loses its last clauses', (tester) async {
      final backend = FakeBackend(card: cardOf(['10:00 Kinderarzt / Los um 09:12, in 12 Min. · Bus 4 um 09:20 ab Klosterallee · Impfpass und Versichertenkarte mitnehmen · Regen ab 14 Uhr'], until: after(60)));
      await pumpMirror(tester, backend, config: briefOnly(), size: const Size(560, 300), clock: clockFrom(tester, start));
      expect(textsOn(tester).last, 'Los um 09:12, in 12 Min.\nBus 4 um 09:20 ab Klosterallee');
    });

    for (final width in [560.0, 1080.0]) {
      testMirror('a sentence of the family as long as it may be stays beside the time to leave, on a card of $width pixels', (tester) async {
        const sentence = 'Denk dran: Taxi vorbestellen, Mama kommt um 7 nach'; // MAX_REMIND in backend/src/config/entryRule.js
        final backend = FakeBackend(card: cardOf(['> 10:00 Physio / Los um 09:12, in 12 Min. · $sentence · Bus 4 um 09:20'], until: after(60)));
        await pumpMirror(tester, backend, config: briefOnly(), size: Size(width, 300), clock: clockFrom(tester, start));
        expect(sentence, hasLength(50));
        expect(textsOn(tester).last.replaceAll(RegExp(r'\s'), ' '), allOf(startsWith('Los um 09:12, in 12 Min.'), contains(sentence)));
      });
    }

    testMirror('a question names everybody who is busy or nobody', (tester) async {
      final backend = FakeBackend(card: cardOf(['> 16:00 Ben abholen / Wer übernimmt? Jonas: Abstimmung Quartalsplanung bis 17:00 · Lena: Fortbildung Kinderschutz bis 18:00'], until: after(60)));
      await pumpMirror(tester, backend, config: briefOnly(), size: const Size(560, 300), clock: clockFrom(tester, start));
      expect(textsOn(tester).last, 'Wer übernimmt?');
    });

    testMirror('a long title is cut, but not the words that say it is no fixed plan', (tester) async {
      final backend = FakeBackend(card: cardOf(['Morgen Jonas: ${'Valencia mit der ganzen Abteilung ' * 5}(noch nicht fest)'], until: after(60)));
      await pumpMirror(tester, backend, config: briefOnly(), size: wide, clock: clockFrom(tester, start));
      expect(textsOn(tester).last, allOf(startsWith('Jonas: Valencia'), endsWith('… (noch nicht fest)')));
    });
  });

  testMirror('a long remark in brackets at the end does not push the title away', (tester) async {
    final title = 'Elternabend (bitte ${'alle Unterlagen vom letzten Mal und ' * 3}Hausschuhe mitbringen)';
    final backend = FakeBackend(card: cardOf(['19:00 $title'], until: after(60)));
    await pumpMirror(tester, backend, config: briefOnly(), size: wide, clock: clockFrom(tester, start));
    expect(textsOn(tester).last, startsWith('Elternabend (bitte alle Unterlagen'));
  });

  testMirror('a font that arrives after the card gives every text its room', (tester) async {
    final backend = FakeBackend(card: cardOf(longestDetail(), until: after(60)));
    final display = buildDisplayTheme({});
    final late = display.copyWith(textTheme: display.textTheme.apply(fontFamily: 'Late'));
    await pumpMirror(tester, backend, config: briefOnly(), size: const Size(560, 300), clock: clockFrom(tester, start), theme: late);
    expect(textsOn(tester).last, 'Wer übernimmt?', reason: 'the font of the tests is wider');

    await tester.runAsync(() async {
      final font = File('fonts/Roboto-Regular.ttf').readAsBytesSync().buffer.asByteData();
      await (FontLoader('Late')..addFont(Future.value(font))).load();
    });
    await tester.pump();
    await tester.pump(briefFade);
    await tester.pump(briefFade);
    expect(textsOn(tester).last, 'Wer übernimmt? Jonas: Workshop bis 18:00\nLena: Vorstellungsgespräch bis 17:00');
  });

  group('little height', () {
    final evening = expectedCard('2026-03-19', '19:00', 'de');
    Future<List<String>> shownAt(WidgetTester tester, double height, {double font = 16}) async {
      final backend = FakeBackend(card: cardOf(evening, until: after(60)));
      await pumpMirror(tester, backend, config: briefOnly(theme: {'fontSizeBase': font}), size: Size(1080, height), clock: clockFrom(tester, start));
      return textsOn(tester);
    }

    testMirror('first the note goes', (tester) async {
      expect(await shownAt(tester, 370), allOf(contains('Ben: Kita-Fest'), isNot(contains('Tante Rosi hat heute Geburtstag'))));
    });

    testMirror('then the last line', (tester) async {
      expect(await shownAt(tester, 300), allOf(contains('Los gegen 06:10'), isNot(contains('Ben: Kita-Fest'))));
    });

    testMirror('a large font setting makes no line go', (tester) async {
      expect(await shownAt(tester, 440, font: 30), contains('Tante Rosi hat heute Geburtstag'));
    });

    testMirror('nor when the titles are long', (tester) async {
      final backend = FakeBackend(card: cardOf([
        for (final time in ['09:00', '10:00', '11:00'])
          '$time Lena: Abstimmung zur Quartalsplanung mit der ganzen Abteilung / Überschneidet sich mit Telefonat Steuerberater, 10:30 bis 11:00 · Regen ab 14 Uhr',
        '~ Sturmböen, 12 bis 20 Uhr',
      ], until: after(60)));
      await pumpMirror(tester, backend, config: briefOnly(theme: {'fontSizeBase': 32}), size: const Size(1080, 680), clock: clockFrom(tester, start));
      expect(textsOn(tester), allOf(contains('11:00'), contains('Sturmböen, 12 bis 20 Uhr')));
    });

    testMirror('a large font setting makes no words go', (tester) async {
      final backend = FakeBackend(card: cardOf(['> 16:00 Ben abholen / Wer übernimmt? Jonas: Abstimmung zur Quartalsplanung bis 17:00 · Lena: Fortbildung Kinderschutz bis 18:00'], until: after(60)));
      await pumpMirror(tester, backend, config: briefOnly(theme: {'fontSizeBase': 32}), size: const Size(1080, 900), clock: clockFrom(tester, start));
      expect(textsOn(tester).last, contains('Lena: Fortbildung Kinderschutz'));
    });

    testMirror('a title of two rows stays inside the lowest card', (tester) async {
      final backend = FakeBackend(card: cardOf(['> Morgen 10:00 Lena: Abstimmung zur Quartalsplanung mit der ganzen Abteilung / Gleis 8'], until: after(60)));
      await pumpMirror(tester, backend, config: briefOnly(), size: const Size(1080, 110), clock: clockFrom(tester, start));
      expect(textsOn(tester), ['Morgen', '10:00', 'Lena: Abstimmung zur Quartalsplanung mit der ganzen Abteilung']);
      expect(tester.takeException(), isNull);
    });

    testMirror('of a single line the detail goes', (tester) async {
      final backend = FakeBackend(card: cardOf(['10:00 Lena: Zahnarzt / Gleis 8'], until: after(60)));
      await pumpMirror(tester, backend, config: briefOnly(), size: const Size(1080, 85), clock: clockFrom(tester, start));
      expect(textsOn(tester), ['10:00', 'Lena: Zahnarzt']);
    });
  });

  testMirror('the font setting of the mirror makes the card larger', (tester) async {
    double? sizeOf(String text) => tester.widget<Text>(find.text(text)).style?.fontSize;
    final backend = FakeBackend(card: cardOf(['10:00 Lena: Zahnarzt'], until: after(60)));
    await pumpMirror(tester, backend, config: briefOnly(theme: {'fontSizeBase': 16}), size: wide, clock: clockFrom(tester, start));
    expect(sizeOf('Lena: Zahnarzt'), 38);
    await pumpMirror(tester, backend, config: briefOnly(theme: {'fontSizeBase': 18}), size: wide, clock: clockFrom(tester, start));
    expect(sizeOf('Lena: Zahnarzt'), 38 * 18 / 16);
  });

  group('without an answer', () {
    testMirror('the last card stays, a line goes when it is over, and after two hours nothing is left', (tester) async {
      final backend = FakeBackend(card: {
        'lines': [
          ...cardOf(['> 08:36 ICE 905 / Los gegen 08:00'], until: after(30))['lines'],
          ...cardOf(['Morgen Elternabend'], until: after(1000))['lines'],
        ],
        'note': null,
      });
      await pumpMirror(tester, backend, config: briefOnly(), size: wide, clock: clockFrom(tester, start));
      backend.card = null;
      await pumpMinutes(tester, 29);
      expect(textsOn(tester), ['08:36', 'ICE 905', 'Los gegen 08:00', 'Morgen', 'Elternabend']);
      await pumpMinutes(tester, 1);
      expect(textsOn(tester), ['Morgen', 'Elternabend']);
      await pumpMinutes(tester, 91);
      expect(textsOn(tester), isEmpty);
      expect(backend.asked.length, greaterThan(100), reason: 'it goes on asking every minute');

      backend.card = cardOf(['10:00 Lena: Zahnarzt'], until: after(1000));
      await pumpMinutes(tester, 1);
      expect(textsOn(tester), ['10:00', 'Lena: Zahnarzt']);
    });

    testMirror('a detail that is only true for a while goes on time', (tester) async {
      final card = cardOf(['> 08:36 ICE 905 / Los um 08:00, in 12 Min.'], until: after(90));
      (card['lines'] as List).single['liveUntil'] = after(2).toUtc().toIso8601String();
      final backend = FakeBackend(card: card);
      await pumpMirror(tester, backend, config: briefOnly(), size: wide, clock: clockFrom(tester, start));
      backend.card = null;
      await pumpMinutes(tester, 2);
      expect(textsOn(tester), ['08:36', 'ICE 905']);
    });
  });

  testMirror('"nothing has changed" is an answer: the card stays for hours and nothing is built again', (tester) async {
    final backend = FakeBackend(card: cardOf(['19:26 ICE 802'], until: after(1000)), birthdayContext: {'memberId': 'm1', 'memberName': 'Mia', 'isTomorrow': true});
    await pumpMirror(tester, backend, config: briefOnly(), size: wide, clock: clockFrom(tester, start));
    final rebuilt = <String>[];
    debugOnRebuildDirtyWidget = (element, builtOnce) => rebuilt.add('${element.widget.runtimeType}');
    await pumpMinutes(tester, 180);
    debugOnRebuildDirtyWidget = null;
    expect(textsOn(tester), ['19:26', 'ICE 802']);
    expect(rebuilt.where((type) => type != 'UncontrolledProviderScope'), isEmpty);
    expect(backend.asked.skip(1).map((request) => request.headers['if-none-match']), everyElement(isNotNull));
  });

  testMirror('a changed text fades for 400 ms, the other texts stand still', (tester) async {
    final backend = FakeBackend(card: cardOf(['> 15:00 Kinderarzt / Los um 14:33, in 12 Min.'], until: after(60)));
    await pumpMirror(tester, backend, config: briefOnly(), size: wide, clock: clockFrom(tester, start));
    backend.card = cardOf(['> 15:00 Kinderarzt / Los um 14:33, in 11 Min.'], until: after(60));
    await tester.pump(minute);
    await tester.pump();
    await tester.pump(briefFade * 0.5);
    double opacityOf(String text) => tester.widget<FadeTransition>(find.ancestor(of: find.text(text), matching: find.byType(FadeTransition)).first).opacity.value;
    expect(opacityOf('Los um 14:33, in 12 Min.'), closeTo(0.5, 0.05));
    expect(opacityOf('Los um 14:33, in 11 Min.'), closeTo(0.5, 0.05));
    expect(opacityOf('Kinderarzt'), 1);
    await tester.pump(briefFade * 0.51);
    await tester.pump();
    expect(textsOn(tester), ['15:00', 'Kinderarzt', 'Los um 14:33, in 11 Min.']);
    expect(tester.binding.hasScheduledFrame, isFalse, reason: 'no animation goes on');
  });

  group('nothing to say', () {
    final nothing = {'lines': [], 'note': null};
    double frameOpacity(WidgetTester tester) => tester.widget<AnimatedOpacity>(find.ancestor(of: find.byType(DailyBriefModule), matching: find.byType(AnimatedOpacity))).opacity;

    testMirror('the card has no text, no size and no frame', (tester) async {
      final config = briefOnly();
      (config['gridLayout']['modules'] as List).single['align'] = 'start';
      await pumpMirror(tester, FakeBackend(card: nothing), config: config, size: wide, clock: clockFrom(tester, start));
      expect(textsOn(tester), isEmpty);
      expect(tester.getSize(find.byType(DailyBriefModule)), Size.zero);
      expect(frameOpacity(tester), 0);
    });

    testMirror('a backend that has never answered leaves it empty, without a spinner', (tester) async {
      await pumpMirror(tester, FakeBackend(), config: briefOnly(), size: wide, clock: clockFrom(tester, start));
      expect(textsOn(tester), isEmpty);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(frameOpacity(tester), 0);
    });

    testMirror('the frame goes with the last line and comes back with the next', (tester) async {
      final backend = FakeBackend(card: cardOf(['10:00 Lena: Zahnarzt'], until: after(600)));
      await pumpMirror(tester, backend, config: briefOnly(), size: wide, clock: clockFrom(tester, start));
      expect(frameOpacity(tester), 1);
      backend.card = nothing;
      await pumpMinutes(tester, 1);
      expect(textsOn(tester), isEmpty);
      expect(frameOpacity(tester), 0);
      backend.card = cardOf(['11:00 Mia: Flöte'], until: after(600));
      await pumpMinutes(tester, 1);
      expect(textsOn(tester), ['11:00', 'Mia: Flöte']);
      expect(frameOpacity(tester), 1);
    });

    testMirror('a rotator does not turn to the empty card', (tester) async {
      final backend = FakeBackend(card: nothing, events: [
        {'id': 'e1', 'title': 'Mia: Schwimmen', 'start': '2026-03-19T10:00:00', 'end': '2026-03-19T11:00:00'},
      ]);
      final config = briefOnly();
      (config['gridLayout']['modules'] as List).single.addAll({
        'type': 'module_rotator',
        'config': {
          'rotationSeconds': 10,
          'modules': [
            {'id': 'a', 'type': 'daily_brief'},
            {'id': 'b', 'type': 'calendar'},
          ],
        },
      });
      await pumpMirror(tester, backend, config: config, size: wide, clock: clockFrom(tester, start));
      for (var i = 0; i < 4; i++) {
        await tester.pump(const Duration(seconds: 5));
        expect(find.text('Mia: Schwimmen'), findsOneWidget);
      }
      backend.card = cardOf(['11:00 Lena: Zahnarzt'], until: after(600));
      await tester.pump(minute);
      final seen = <bool>{};
      for (var i = 0; i < 6; i++) {
        await tester.pump(const Duration(seconds: 5));
        seen.add(find.text('Lena: Zahnarzt').evaluate().isNotEmpty);
      }
      expect(seen, {true, false}, reason: 'with something to say it takes its turn');
    });
  });

  testMirror('the birthday is still celebrated', (tester) async {
    final backend = FakeBackend(card: {'lines': [], 'note': null}, birthdayContext: {'memberId': 'm1', 'memberName': 'Mia', 'isToday': true, 'turning': 9});
    await pumpMirror(tester, backend, config: briefOnly(), size: wide, clock: clockFrom(tester, start));
    expect(find.textContaining('Mia'), findsOneWidget);
    await tester.pump(const Duration(seconds: 9));
    expect(find.textContaining('Mia'), findsNothing);
  });
}
