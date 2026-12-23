import 'dart:ui' as ui show Image;
import 'dart:ui' show ClipOp, PictureRecorder;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/birthday/countdown.dart';
import 'package:mirrorial_display/festive/birthday/party_day.dart';
import 'package:mirrorial_display/festive/birthday/party_table.dart';
import 'package:mirrorial_display/festive/birthday/birthday.dart';
import 'package:mirrorial_display/festive/festive.dart';
import 'package:mirrorial_display/festive/words.dart';
import 'package:mirrorial_display/services/ha_service.dart';

import '../../support/birthday.dart';
import '../../support/display.dart';
import '../../support/pictures.dart';

/// Counts what is drawn instead of drawing it. Any other call fails the test.
class _CountingCanvas implements Canvas {
  int calls = 0;
  double pixels = 0;

  @override
  void drawRawAtlas(ui.Image atlas, Float32List transforms, Float32List rects, Int32List? colors, BlendMode? blendMode, Rect? cullRect, Paint paint) {
    calls += 1;
    for (var at = 0; at < rects.length; at += 4) {
      final scaleSquared = transforms[at] * transforms[at] + transforms[at + 1] * transforms[at + 1];
      pixels += scaleSquared * (rects[at + 2] - rects[at]) * (rects[at + 3] - rects[at + 1]);
    }
  }

  /// A point of light on the greeting.
  @override
  void drawImageRect(ui.Image image, Rect src, Rect dst, Paint paint) {
    calls += 1;
    pixels += dst.width * dst.height;
  }

  /// The strings of the balloons.
  @override
  void drawPath(Path path, Paint paint) => calls += 1;

  @override
  void clipRect(Rect rect, {ClipOp clipOp = ClipOp.intersect, bool doAntiAlias = true}) {}
  @override
  void save() {}
  @override
  void restore() {}
  @override
  void translate(double dx, double dy) {}
  @override
  void rotate(double radians) {}
  @override
  void scale(double sx, [double? sy]) {}

  @override
  dynamic noSuchMethod(Invocation invocation) => fail('unexpected ${invocation.memberName}');
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('all presents are two draw calls, and a guest is a few more, without a layer or a blur', () {
    const screen = Size(1080, 1920);
    final table = PartyTable(), words = WordPlaces();
    addTearDown(table.dispose);
    final countdown = Countdown.to(DateTime(2027, 3, 14));
    _CountingCanvas at(DateTime now, {bool isCounted = true}) {
      final canvas = _CountingCanvas(), visit = countdown.visitAt(now);
      table.paint(
        isCounted ? canvas : Canvas(PictureRecorder()),
        (mirror: screen, clock: const Rect.fromLTRB(16, 16, 1064, 159), top: 2, shelf: null),
        3,
        now: now,
        words: words,
        line: (whose: 'Mias Geburtstag', when: 'morgen'),
        styles: (whose: const TextStyle(fontSize: 24), when: const TextStyle(fontSize: 24)),
        countdown: countdown,
        visit: visit == null || now.isBefore(visit.from) ? null : visit,
      );
      return canvas;
    }

    at(DateTime(2027, 3, 13, 22), isCounted: false); // the drawings are made with the first picture
    final quiet = at(DateTime(2027, 3, 13, 22));
    expect(quiet.calls, 2);
    expect(quiet.pixels / (screen.width * screen.height), lessThan(0.05));

    var most = 0, pixels = 0.0;
    for (var day = 11; day < 14; day++) {
      for (var number = 0; number < countdown.visitsPerDay; number++) {
        for (var tenth = 0; tenth < 96; tenth += 2) {
          final canvas = at(DateTime(2027, 3, day, 7, 30 * number, 0, 100 * tenth));
          if (canvas.calls > most) most = canvas.calls;
          if (canvas.pixels > pixels) pixels = canvas.pixels;
        }
      }
    }
    debugPrint('birthday: ${quiet.calls} draw calls, ${(100 * quiet.pixels / (screen.width * screen.height)).toStringAsFixed(1)} % of the pixels of the screen; '
        'with a guest up to $most and ${(100 * pixels / (screen.width * screen.height)).toStringAsFixed(1)} %');
    expect(most, lessThanOrEqualTo(8));
    expect(pixels / (screen.width * screen.height), lessThan(0.06));
  });

  test('the decorations and the greeting are few draw calls, without a layer or a blur, also at the full hour', () {
    const screen = Size(1080, 1920);
    final party = PartyDay(), words = WordPlaces();
    addTearDown(party.dispose);
    // The mirror of a family, and as if it had no words: everything is as large as it gets.
    const room = DayRoom(
      mirror: screen,
      modules: [
        (type: 'weather', place: Rect.fromLTRB(16, 175, 1064, 476)),
        (type: 'module_rotator', place: Rect.fromLTRB(16, 532, 1064, 714)),
        (type: 'daily_brief', place: Rect.fromLTRB(16, 730, 1064, 992)),
        (type: 'calendar', place: Rect.fromLTRB(16, 1365, 1064, 1904)),
      ],
      greeting: Rect.fromLTRB(16, 992, 1064, 1365),
    );
    _CountingCanvas at(DateTime now, double seconds, {bool isCounted = true}) {
      final canvas = _CountingCanvas();
      party.paint(isCounted ? canvas : Canvas(PictureRecorder()), room, seconds, now: now, words: words, today: const [(name: 'Mia', turning: 9)], locale: 'de');
      return canvas;
    }

    String told(int calls, double pixels) => '$calls draw calls, ${(100 * pixels / (screen.width * screen.height)).toStringAsFixed(1)} % of the pixels of the screen';
    ({int calls, double pixels}) most(DateTime from, Duration length, double seconds) {
      var calls = 0, pixels = 0.0;
      for (var passed = Duration.zero; passed < length; passed += const Duration(milliseconds: 100)) {
        final canvas = at(from.add(passed), seconds + passed.inMilliseconds / 1000);
        if (canvas.calls > calls) calls = canvas.calls;
        if (canvas.pixels > pixels) pixels = canvas.pixels;
      }
      return (calls: calls, pixels: pixels);
    }

    final hour = DateTime(2027, 3, 14, 10), before = hour.subtract(const Duration(minutes: 1));
    at(before, 0, isCounted: false);
    at(before, 3, isCounted: false); // the drawings are made with the first pictures
    at(hour.add(const Duration(seconds: 5)), 4, isCounted: false);
    expect(party.worn, hasLength(5));
    final quiet = most(before, const Duration(seconds: 50), 5), show = most(hour, const Duration(seconds: 17), 65);
    debugPrint('the birthday: up to ${told(quiet.calls, quiet.pixels)}; at the full hour up to ${told(show.calls, show.pixels)}');
    expect(quiet.calls, lessThanOrEqualTo(8));
    expect(quiet.pixels / (screen.width * screen.height), lessThan(0.21));
    expect(show.calls, lessThanOrEqualTo(11));
    expect(show.pixels / (screen.width * screen.height), lessThan(0.24));
  });

  // A birthday alone may touch no more of the screen than Christmas alone.
  group('all that is festive on the mirror of a family,', () {
    setUpAll(prepareDisplay);

    for (final (name, birthdays, day, mostCalls, mostPixels) in const [
      ('at Christmas', <Map<String, dynamic>>[], (2026, 12, 27), 5, 0.23),
      ('on a birthday', mia, (2027, 3, 14), 7, 0.23),
      ('on a birthday at Christmas', [{'name': 'Mia', 'day': '2026-12-27', 'turning': 9}], (2026, 12, 27), 12, 0.42),
    ]) {
      testMirror(name, (tester) async {
        const size = Size(1080, 1920);
        final (year, month, date) = day;
        await pumpMirror(tester, partyBackend(birthdays), config: familyMirror(size), size: size, clock: clockFrom(tester, DateTime(year, month, date, 13, 59, 30)), weather: winterWeather, overrides: [haProvider.overrideWith((ref) => FamilyHome())]);
        await watch(tester, const Duration(seconds: 8));
        ({int calls, double pixels}) drawn() {
          final canvas = _CountingCanvas();
          for (final layer in [FestiveBackground, FestiveForeground, BirthdayLayer]) {
            for (final paint in find.descendant(of: find.byType(layer), matching: find.byType(CustomPaint)).evaluate()) {
              (paint.widget as CustomPaint).painter!.paint(canvas, paint.size!);
            }
          }
          return (calls: canvas.calls, pixels: canvas.pixels / (size.width * size.height));
        }

        Future<({int calls, double pixels})> most(int pictures) async {
          var calls = 0, pixels = 0.0;
          for (var i = 0; i < pictures; i++) {
            final now = drawn();
            if (now.calls > calls) calls = now.calls;
            if (now.pixels > pixels) pixels = now.pixels;
            await tester.pump(const Duration(milliseconds: 100));
          }
          return (calls: calls, pixels: pixels);
        }

        final quiet = await most(200);
        await watch(tester, const Duration(seconds: 2));
        final hour = await most(170);
        String told(({int calls, double pixels}) most) => '${most.calls} draw calls, ${(100 * most.pixels).toStringAsFixed(1)} %';
        debugPrint('$name: up to ${told(quiet)}; at the full hour up to ${told(hour)}');
        expect(quiet.calls, lessThanOrEqualTo(mostCalls));
        expect(quiet.pixels, lessThan(mostPixels));
        expect(hour.calls, lessThanOrEqualTo(mostCalls + 2));
        expect(hour.pixels, lessThan(mostPixels + 0.03));
      });
    }
  });
}
