import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/layout/layout_helpers.dart';
import 'package:mirrorial_display/models/bin_days.dart';
import 'package:mirrorial_display/widgets/modules/bins_module.dart';

import 'support/display.dart';
import 'support/layouts.dart';

Map<String, dynamic> bin(String day, String name, [String color = '#60a5fa']) => {'day': day, 'name': name, 'color': color};

/// A mirror with nothing but the bins, on a place of the real grid.
Map<String, dynamic> binsOnly(int w, int h, {bool isUpright = true, String align = 'stretch', String locale = 'de', num fontSize = 16, num gap = 8}) => {
      'system': {'displayLocale': locale},
      'theme': {'fontSizeBase': fontSize},
      'festive': {'christmas': {'enabled': false}}, // it would move everything
      'gridLayout': {
        'columns': isUpright ? 24 : 30,
        'rows': isUpright ? 48 : 20,
        'gap': gap,
        'modules': [
          {'type': 'bins', 'x': 0, 'y': 0, 'w': w, 'h': h, 'align': align, 'config': {}},
        ],
      },
    };

void main() {
  setUpAll(prepareDisplay);

  final saturday = DateTime(2026, 12, 26, 10);
  final winter = [
    bin('2026-12-26', 'Biotonne', '#4ade80'),
    bin('2026-12-27', 'Papier'),
    bin('2026-12-27', 'Restmüll', '#a1a1aa'),
    bin('2026-12-30', 'Gelber Sack', '#facc15'),
    bin('2027-01-02', 'Glas', '#2dd4bf'),
  ];

  /// Every text on the glass, in the order of the widgets.
  List<String> read(WidgetTester tester) => tester.widgetList<Text>(find.byType(Text)).map((text) => text.data!).toList();
  Finder symbols() => find.descendant(of: find.byType(BinsModule), matching: find.byType(CustomPaint));

  Future<FakeBackend> hang(WidgetTester tester, List<Map<String, dynamic>> bins, {Map<String, dynamic>? config, Size size = portrait, DateTime? now}) async {
    final backend = FakeBackend(card: {'lines': []}, bins: bins);
    await pumpMirror(tester, backend, config: config ?? binsOnly(12, 12), size: size, clock: clockFrom(tester, now ?? saturday));
    return backend;
  }

  testMirror('today, tomorrow, the day of the week, and a date from the seventh day on', (tester) async {
    await hang(tester, winter);
    expect(read(tester), ['Heute', 'Biotonne', 'Morgen', 'Papier', 'Restmüll', 'Mittwoch', 'Gelber Sack', 'Sa., 2. Jan.', 'Glas']);
  });

  testMirror('in English', (tester) async {
    await hang(tester, [...winter.take(1), ...winter.skip(3)], config: binsOnly(12, 12, locale: 'en'));
    expect(read(tester), ['Today', 'Biotonne', 'Wednesday', 'Gelber Sack', 'Sat, 2 Jan', 'Glas']);
  });

  testMirror('each bin has its colour', (tester) async {
    await hang(tester, winter);
    final colors = [for (final paint in tester.widgetList<CustomPaint>(symbols())) (paint.painter as dynamic).color as Color];
    expect(colors, const [Color(0xFF4ADE80), Color(0xFF60A5FA), Color(0xFFA1A1AA), Color(0xFFFACC15), Color(0xFF2DD4BF)]);
  });

  test('a backend from before the update, and an odd answer, stop nothing', () {
    expect(collectionsFrom(null), isEmpty);
    expect(collectionsFrom([7, {'name': 'Papier'}, {'day': 'bald'}, {'day': '2026-12-27', 'color': 'blue'}]), [(day: DateTime(2026, 12, 27), name: '', color: const Color(0xFFD4D4D8))]);
  });

  test('the days are counted over the change to summer time', () {
    final days = BinDays(DateTime(2027, 3, 27), const []);
    expect([for (final day in [27, 28, 29]) days.until(DateTime(2027, 3, day))], [0, 1, 2]);
  });

  // ---- what it says when there is nothing ----

  testMirror('without a date it says so in one sentence, in the smallest place and in the largest letters', (tester) async {
    for (final (locale, sentence) in [('de', 'Keine Abholung in Sicht'), ('en', 'No collection coming up')]) {
      for (final fontSize in [8, 16, 64]) {
        await hang(tester, const [], config: binsOnly(6, 3, locale: locale, fontSize: fontSize));
        expect(read(tester), [sentence]);
        final box = tester.getRect(find.byType(BinsModule));
        expect(box.contains(tester.getBottomRight(find.byType(Text)) - const Offset(1, 1)), isTrue, reason: '$locale $fontSize');
        expect(tester.takeException(), null);
      }
    }
  });

  testMirror('a backend that has never answered is no empty calendar', (tester) async {
    final backend = FakeBackend(bins: winter);
    await pumpMirror(tester, backend, config: binsOnly(12, 6), size: portrait, clock: clockFrom(tester, saturday));
    await tester.pump(const Duration(seconds: 2));
    expect(read(tester), ['Keine Verbindung']);
    backend.card = {'lines': []};
    await tester.pump(const Duration(seconds: 16));
    await tester.pump();
    expect(read(tester).first, 'Heute');
  });

  // ---- time ----

  testMirror('at midnight the day before is gone, also when the backend is away for days', (tester) async {
    final print = debugPrint;
    debugPrint = (_, {wrapWidth}) {}; // each question without an answer is a line
    final backend = await hang(tester, winter, now: DateTime(2026, 12, 26, 23, 59, 30));
    expect(read(tester).take(3), ['Heute', 'Biotonne', 'Morgen']);
    backend.card = null; // an outage
    await tester.pump(const Duration(seconds: 31));
    await tester.pump();
    expect(read(tester).take(4), ['Heute', 'Papier', 'Restmüll', 'Mittwoch']);
    await tester.pump(const Duration(days: 1));
    await tester.pump();
    expect(read(tester), ['Mittwoch', 'Gelber Sack', 'Samstag', 'Glas']);
    await tester.pump(const Duration(days: 4));
    await tester.pump();
    expect(read(tester), ['Morgen', 'Glas'], reason: 'it is 1 January');
    debugPrint = print;
  });

  testMirror('it changes with the next answer, and draws nothing in between', (tester) async {
    final backend = await hang(tester, winter);
    await countPictures(tester, const Duration(seconds: 3));
    expect(await countPictures(tester, const Duration(seconds: 50)), 0);
    backend.card = {'lines': [], 'note': 'something else'};
    expect(await countPictures(tester, const Duration(seconds: 60)), lessThanOrEqualTo(1), reason: 'the brief alone has changed');
    backend.bins = [bin('2026-12-28', 'Restmüll')];
    await countPictures(tester, const Duration(seconds: 61));
    expect(read(tester), ['Montag', 'Restmüll']);
  });

  // ---- room ----

  /// Everything of the module lies in its place, and no text is smaller than what can be read from two metres.
  void expectReadable(WidgetTester tester, String reason) {
    expect(tester.takeException(), null, reason: reason);
    final box = tester.getRect(find.byType(BinsModule)).inflate(0.5);
    for (final finder in [find.byType(Text), symbols()]) {
      for (final element in finder.evaluate()) {
        final place = tester.getRect(find.byWidget(element.widget));
        expect(box.contains(place.topLeft) && box.contains(place.bottomRight), isTrue, reason: '$reason: ${element.widget} at $place outside of $box');
      }
    }
    for (final text in tester.widgetList<Text>(find.byType(Text))) {
      expect(text.style!.fontSize, greaterThanOrEqualTo(16.9), reason: '$reason: ${text.data}');
    }
  }

  const many = ['Papier', 'Restmüll', 'Gelber Sack', 'Biotonne'];
  const long = ['Restabfallbehälter 120 Liter vierwöchentlich', 'Donaudampfschifffahrtsgesellschaftstonne', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW'];

  for (final isUpright in [true, false]) {
    final size = isUpright ? portrait : landscape;
    final places = isUpright ? [(6, 3), (6, 6), (8, 4), (12, 6), (12, 12), (24, 3), (24, 6), (6, 24), (24, 48)] : [(5, 3), (5, 6), (8, 3), (10, 5), (10, 10), (30, 3), (30, 5), (5, 20), (30, 20)];
    testMirror('everything of the next day is there in every place, ${isUpright ? 'upright' : 'sideways'}', (tester) async {
      for (final (w, h) in places) {
        for (final fontSize in [8, 16, 18, 32, 64]) {
          for (var count = 1; count <= many.length; count += 1) {
            final bins = [for (final name in many.take(count)) bin('2026-12-27', name), bin('2026-12-30', 'Glas'), bin('2027-01-13', 'Restmüll')];
            await hang(tester, bins, config: binsOnly(w, h, isUpright: isUpright, fontSize: fontSize), size: size);
            final reason = '$count bins on $w x $h with letters of $fontSize';
            expectReadable(tester, reason);
            expect(read(tester).first, 'Morgen', reason: reason);
            for (final name in many.take(count)) {
              expect(find.textContaining(name), findsWidgets, reason: reason);
            }
            if (count < 4) expect(tester.renderObject<RenderParagraph>(find.textContaining(many[count - 1]).first).didExceedMaxLines, isFalse, reason: '$reason: nothing is cut');
            expect(symbols().evaluate().length, greaterThanOrEqualTo(count), reason: reason);
          }
        }
      }
    });

    testMirror('long names stay in every place, ${isUpright ? 'upright' : 'sideways'}', (tester) async {
      for (final (w, h) in places) {
        for (final (gap, fontSize) in [(8, 16), (24, 16), (24, 64)]) {
          for (final align in ['stretch', 'center', 'end']) {
            await hang(tester, [for (final name in long) bin('2026-12-27', name), for (final name in long) bin('2026-12-28', name)],
                config: binsOnly(w, h, isUpright: isUpright, fontSize: fontSize, gap: gap, align: align), size: size);
            expectReadable(tester, '$w x $h, gap $gap, $align, letters of $fontSize');
            expect(symbols().evaluate().length, greaterThanOrEqualTo(3));
          }
        }
      }
    });
  }

  testMirror('the usual size has room for four days with two bins each', (tester) async {
    final bins = [for (final day in ['2026-12-26', '2026-12-28', '2027-01-09', '2027-01-11']) ...[bin(day, 'Papier'), bin(day, 'Restmüll')]];
    for (final (w, h, isUpright) in [(12, 6, true), (10, 5, false)]) {
      await hang(tester, bins, config: binsOnly(w, h, isUpright: isUpright), size: isUpright ? portrait : landscape);
      expect(find.text('Papier'), findsNWidgets(4), reason: '$w x $h');
      expect(tester.widget<Text>(find.text('Heute')).style!.fontSize, 22);
    }
  });

  testMirror('a long name takes the whole width before it is cut, and one day alone the whole tile', (tester) async {
    await hang(tester, [bin('2026-12-27', long.first), ...winter.skip(3)], config: binsOnly(12, 6));
    expect(tester.renderObject<RenderParagraph>(find.text(long.first)).didExceedMaxLines, isFalse);
    expect(find.text('Gelber Sack'), findsOneWidget);
  });

  testMirror('letters grow with the setting where there is room, and never at the cost of the next day', (tester) async {
    double sizeOf(String text) => tester.widget<Text>(find.text(text)).style!.fontSize!;
    Future<double> on(int w, int h, num fontSize) async {
      await hang(tester, [bin('2026-12-27', 'Papier')], config: binsOnly(w, h, fontSize: fontSize));
      return sizeOf('Papier');
    }

    expect(await on(12, 12, 16), 26);
    expect(await on(12, 12, 32), 52);
    expect(await on(6, 3, 64), inInclusiveRange(20, 40));
  });

  testMirror('in the middle or at one side the days keep together', (tester) async {
    for (final (align, isMiddle) in [('center', true), ('end', false)]) {
      await hang(tester, [bin('2026-12-27', 'Papier')], config: binsOnly(12, 12, align: align));
      final text = tester.getRect(find.text('Papier'));
      final shell = tester.getRect(find.byType(BinsModule));
      expect(shell.width, lessThan(200));
      if (isMiddle) expect((text.center.dx - gridPlaces(gridFor(binsOnly(12, 12), portrait), portrait).single.center.dx).abs(), lessThan(30));
    }
  });

  testMirror('it takes turns with other parts', (tester) async {
    final config = mirrorOf(1, 1, const []);
    config['festive'] = {'christmas': {'enabled': false}};
    (config['gridLayout'] as Map)['modules'] = [
      {
        'type': 'module_rotator', 'x': 0, 'y': 0, 'w': 1, 'h': 1, //
        'config': {
          'rotationSeconds': 5,
          'modules': [
            {'type': 'clock'},
            {'type': 'bins'},
          ],
        },
      },
    ];
    await hang(tester, winter, config: config, size: const Size(540, 300));
    expect(find.text('Biotonne'), findsNothing);
    await countPictures(tester, const Duration(seconds: 7));
    expect(find.text('Biotonne'), findsOneWidget);
  });
}
