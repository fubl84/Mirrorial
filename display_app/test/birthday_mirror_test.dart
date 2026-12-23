import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/birthday/birthday.dart';
import 'package:mirrorial_display/festive/birthday/countdown.dart';
import 'package:mirrorial_display/festive/festive.dart';
import 'package:mirrorial_display/festive/season.dart';
import 'package:mirrorial_display/layout/layout_helpers.dart';
import 'package:mirrorial_display/main.dart';
import 'package:mirrorial_display/services/slow_clock.dart';

import 'support/display.dart';
import 'support/layouts.dart';

/// What the birthday draws, and nothing else of the mirror.
class Drawn {
  final ByteData _pixels;
  final int _width;

  Drawn(this._pixels, this._width);

  /// The place around everything that can be seen in [area].
  Rect? within(Rect area) {
    double? left, top, right, bottom;
    final height = _pixels.lengthInBytes ~/ 4 ~/ _width;
    for (var y = area.top.floor().clamp(0, height); y < area.bottom.ceil().clamp(0, height); y++) {
      for (var x = area.left.floor().clamp(0, _width); x < area.right.ceil().clamp(0, _width); x++) {
        if (_pixels.getUint8(4 * (y * _width + x) + 3) < 8) continue;
        left = left == null || x < left ? x.toDouble() : left;
        right = right == null || x + 1 > right ? x + 1.0 : right;
        top ??= y.toDouble();
        bottom = y + 1.0;
      }
    }
    return left == null ? null : Rect.fromLTRB(left, top!, right!, bottom!);
  }
}

Future<Drawn> drawn(WidgetTester tester) async {
  final layer = find.descendant(of: find.byType(BirthdayLayer), matching: find.byType(RepaintBoundary)).first;
  final image = tester.renderObject<RenderRepaintBoundary>(layer).toImageSync();
  final pixels = (await tester.runAsync(() => image.toByteData()))!;
  final width = image.width;
  image.dispose();
  return Drawn(pixels, width);
}

/// The words of all modules, and where they are.
Map<Rect, String> wordsOf(WidgetTester tester) => {
      for (final word in find.descendant(of: find.byType(Mirror), matching: find.byType(RichText)).evaluate())
        if (word.renderObject case final RenderBox box) MatrixUtils.transformRect(box.getTransformTo(null), Offset.zero & box.size): (word.widget as RichText).text.toPlainText(),
    };

Future<void> watch(WidgetTester tester, Duration time) async {
  const step = Duration(milliseconds: 100);
  for (var passed = Duration.zero; passed < time; passed += step) {
    await tester.pump(step);
  }
}

void main() {
  setUpAll(prepareDisplay);

  const mia = [{'name': 'Mia', 'day': '2027-03-14', 'turning': 9}];
  FakeBackend backend([List<Map<String, dynamic>> birthdays = mia]) => FakeBackend(
        card: cardOf(['> 16:00 Ben: Schwimmen / Handtuch und Badekappe mitnehmen', '19:00 Elternabend', '~ Morgen Regen'], until: DateTime(2028)),
        birthdays: birthdays,
        events: [
          for (final (title, day, hour) in [('Schwimmen', 11, 16), ('Oma Rosi', 12, 12), ('Zahnarzt', 13, 10), ('Kino', 14, 17)])
            {'id': title, 'title': title, 'start': DateTime(2027, 3, day, hour).toIso8601String(), 'end': DateTime(2027, 3, day, hour + 1).toIso8601String(), 'isAllDay': false},
        ],
      );

  ProviderContainer containerOf(WidgetTester tester) => tester.widget<UncontrolledProviderScope>(find.byType(UncontrolledProviderScope)).container;

  group('no present and no guest covers a word:', () {
    for (final MapEntry(key: name, value: (config, size)) in layouts.entries) {
      for (final (season, birthdays, day) in [
        ('', mia, DateTime(2027, 3, 14)),
        (' at Christmas', const [{'name': 'Mia', 'day': '2026-12-26', 'turning': null}], DateTime(2026, 12, 26)),
      ]) {
        testMirror('$name$season', (tester) async {
          var now = clockFrom(tester, day.subtract(const Duration(days: 1)));
          await pumpMirror(tester, backend(birthdays), config: config, size: size, clock: () => now(), weather: weatherOf('cloudy'));
          await watch(tester, const Duration(seconds: 3));
          final container = containerOf(tester);
          final countdown = Countdown.to(day);
          final visits = {
            for (final arrival in countdown.arrivals(12)) if (arrival.number case final number?) (arrival.day, number),
            (2, 0), (2, 1), // these only have a look
          };
          var seen = 0;
          for (final (visitDay, number) in visits) {
            now = clockFrom(tester, DateTime(day.year, day.month, day.day - 3 + visitDay, 7, 30 * number).subtract(const Duration(milliseconds: 100)));
            container
              ..invalidate(partyProvider)
              ..invalidate(visitProvider);
            await watch(tester, const Duration(seconds: 1));
            for (var i = 0; i < 7; i++) {
              final picture = await drawn(tester);
              if (picture.within(Offset.zero & size) != null) seen += 1;
              for (final MapEntry(key: place, value: text) in wordsOf(tester).entries) {
                final on = picture.within(place.intersect(Offset.zero & size));
                expect(on, isNull, reason: 'something is at $on on "$text" at $place, ${now()}');
              }
              await watch(tester, const Duration(milliseconds: 1300));
            }
          }
          expect(seen, visits.length * 7, reason: 'the presents are always there');
        });
      }
    }
  });

  testMirror('on the other days there is no layer, no picture and no clock that ticks', (tester) async {
    var made = 0;
    ui.Image.onCreate = (_) => made += 1;
    addTearDown(() => ui.Image.onCreate = null);
    final config = mirrorOf(4, 8, [('clock', 0, 0, 4, 1), ('calendar', 0, 5, 4, 3)]);
    await pumpMirror(tester, backend(), config: config, size: portrait, clock: clockFrom(tester, DateTime(2027, 3, 10, 9)));
    await watch(tester, const Duration(seconds: 5));
    expect(tester.getSize(find.byType(BirthdayLayer)), Size.zero);
    expect(containerOf(tester).read(slowClockProvider).isRunning, isFalse);
    expect(made, 0);
  });

  testMirror('without a guest it draws five pictures a second, and with one fifteen', (tester) async {
    await pumpMirror(tester, backend(), config: mirrorOf(4, 8, [('clock', 0, 0, 4, 1)]), size: portrait, clock: clockFrom(tester, DateTime(2027, 3, 12, 10, 28, 50)));
    await countPictures(tester, const Duration(seconds: 5));
    expect(await countPictures(tester, const Duration(seconds: 60)) / 60, lessThan(5.5));
    await countPictures(tester, const Duration(seconds: 6)); // up to half past ten
    expect(await countPictures(tester, const Duration(seconds: 6)) / 6, closeTo(15, 1));
    await countPictures(tester, const Duration(seconds: 5));
    expect(await countPictures(tester, const Duration(seconds: 30)) / 30, lessThan(5.5));
  });

  testMirror('at Christmas it needs no pictures of its own, also while a guest is there', (tester) async {
    await pumpMirror(tester, backend(const [{'name': 'Mia', 'day': '2026-12-26', 'turning': null}]),
        config: mirrorOf(4, 8, [('clock', 0, 0, 4, 1)]), size: portrait, clock: clockFrom(tester, DateTime(2026, 12, 25, 10, 29, 50)));
    await countPictures(tester, const Duration(seconds: 5));
    expect(await countPictures(tester, const Duration(seconds: 20)) / 20, closeTo(15, 0.5), reason: 'as many as at Christmas alone');
  });

  testMirror('the drawings are made once, and none stays behind', (tester) async {
    var made = 0;
    final kept = <ui.Image>{};
    ui.Image.onCreate = (image) {
      made += 1;
      kept.add(image);
    };
    ui.Image.onDispose = kept.remove;
    addTearDown(() => ui.Image.onCreate = ui.Image.onDispose = null);
    var now = clockFrom(tester, DateTime(2027, 3, 13, 10, 28));
    await pumpMirror(tester, backend(), config: hallMirror(), size: portrait, clock: () => now(), weather: weatherOf('cloudy'));
    await watch(tester, const Duration(seconds: 5));
    final first = made;
    expect(kept, hasLength(2), reason: 'the presents with their guests, and the line');
    await watch(tester, const Duration(minutes: 4));
    expect(made, first);

    now = clockFrom(tester, DateTime(2027, 3, 13, 23, 59, 50));
    containerOf(tester).invalidate(partyProvider);
    await watch(tester, const Duration(seconds: 20));
    expect(kept, hasLength(2), reason: 'the line is written again, the presents stay');
    expect(made, first + 1);

    now = clockFrom(tester, DateTime(2027, 3, 14, 23, 59, 50));
    containerOf(tester).invalidate(partyProvider);
    await watch(tester, const Duration(seconds: 20));
    expect(tester.getSize(find.byType(BirthdayLayer)), Size.zero);
    expect(kept, isEmpty);
  });

  testMirror('they stay where they are while the minutes pass', (tester) async {
    await pumpMirror(tester, backend(), config: hallMirror(), size: portrait, clock: clockFrom(tester, DateTime(2027, 3, 13, 22, 57)), weather: weatherOf('cloudy'));
    await watch(tester, const Duration(seconds: 5));
    final line = containerOf(tester).read(partyTableProvider).line;
    expect(line, hasLength(2));
    for (var minute = 0; minute < 20; minute++) {
      await watch(tester, const Duration(minutes: 1));
      expect(containerOf(tester).read(partyTableProvider).line, line, reason: 'at minute $minute');
    }
  });

  // "Donnerstag" is wider than "Freitag" and leaves less room beside the time.
  group('there is room for the same presents on every day of the week, on a clock of', () {
    for (final columns in [24, 23, 22, 21]) {
      testMirror('$columns columns', (tester) async {
        final sizes = <int>{};
        var now = clockFrom(tester, DateTime(2027, 3, 1));
        final everyDay = [for (var day = 1; day <= 28; day++) {'name': 'Mia', 'day': '2027-03-${'$day'.padLeft(2, '0')}', 'turning': null}];
        final config = hallMirror();
        (config['gridLayout']['modules'] as List).first['w'] = columns;
        await pumpMirror(tester, backend(everyDay), config: config, size: portrait, clock: () => now(), weather: weatherOf('cloudy'));
        for (var day = 8; day < 15; day++) {
          now = clockFrom(tester, DateTime(2027, 3, day, 20, 0, 30));
          await watch(tester, const Duration(seconds: 63)); // the clock shows the day with its next minute
          sizes.add(containerOf(tester).read(partyTableProvider).size);
        }
        expect(sizes, hasLength(1), reason: '$sizes presents');
      });
    }
  });

  testMirror('without room at the clock they get a place of their own, and with Christmas it is above the landscape', (tester) async {
    final (config, size) = layouts['only a calendar over everything']!;
    await pumpMirror(tester, backend(const [{'name': 'Mia', 'day': '2026-12-26', 'turning': null}]), config: config, size: size, clock: clockFrom(tester, DateTime(2026, 12, 25, 12)), weather: weatherOf('cloudy'));
    await watch(tester, const Duration(seconds: 4));
    final place = (await drawn(tester)).within(Offset.zero & size)!;
    expect(place.bottom, lessThanOrEqualTo(size.height * 7 / 8 + 1));
    expect(place.width, greaterThan(300));
    expect(containerOf(tester).read(roomNeedsProvider), (scene: true, greeting: false, shelf: true));
  });

  group('very long names keep to their place and leave the day readable:', () {
    final names = [for (final name in ['Maximiliana-Sophie', 'Bartholomäus', 'Friederike', 'Konstantin']) {'name': name, 'day': '2027-03-14', 'turning': null}];
    for (final MapEntry(key: name, value: (config, size)) in layouts.entries) {
      testMirror(name, (tester) async {
        await pumpMirror(tester, backend(names), config: config, size: size, clock: clockFrom(tester, DateTime(2027, 3, 13, 22)), weather: weatherOf('cloudy'));
        await watch(tester, const Duration(seconds: 4));
        final line = containerOf(tester).read(partyTableProvider).line;
        expect(line, hasLength(2), reason: 'the names, and the day beside or below them');
        expect(line.first.overlaps(line.last), isFalse);
        for (final place in line) {
          expect((Offset.zero & size).intersect(place), place);
          expect(wordsOf(tester).keys.where((word) => word.overlaps(place)), isEmpty);
        }
      });
    }
  });

  testMirror('the days before a birthday can be tried out on any day', (tester) async {
    final start = DateTime(2027, 7, 14, 12);
    final config = hallMirror(festive: {
      'birthday': {'enabled': false},
      'tryOut': {'mode': 'birthday_before', 'until': start.add(tryOutTime).toUtc().toIso8601String()},
    });
    await pumpMirror(tester, backend(const []), config: config, size: portrait, clock: clockFrom(tester, start), weather: weatherOf('cloudy'));
    final clock = gridPlaces(gridFor(config, portrait), portrait).first;
    Future<double> wide() async {
      final left = (await drawn(tester)).within(Rect.fromLTRB(clock.left, clock.top + 60, clock.center.dx, clock.bottom));
      return left?.width ?? 0;
    }

    await watch(tester, const Duration(seconds: 38));
    final first = await wide();
    await watch(tester, const Duration(seconds: 40));
    final second = await wide();
    await watch(tester, const Duration(seconds: 40));
    expect(first, greaterThan(40));
    expect(second, greaterThan(first));
    await watch(tester, const Duration(seconds: 5));
    expect(tester.getSize(find.byType(BirthdayLayer)), Size.zero);
  });
}
