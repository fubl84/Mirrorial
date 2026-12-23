import 'dart:ui';

import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart' show TextStyle;
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/birthday/countdown.dart';
import 'package:mirrorial_display/festive/birthday/party_table.dart';
import 'package:mirrorial_display/festive/words.dart';

/// Counts what is drawn instead of drawing it. Any other call fails the test.
class _CountingCanvas implements Canvas {
  int calls = 0;
  double pixels = 0;

  @override
  void drawRawAtlas(Image atlas, Float32List transforms, Float32List rects, Int32List? colors, BlendMode? blendMode, Rect? cullRect, Paint paint) {
    calls += 1;
    for (var at = 0; at < rects.length; at += 4) {
      final scaleSquared = transforms[at] * transforms[at] + transforms[at + 1] * transforms[at + 1];
      pixels += scaleSquared * (rects[at + 2] - rects[at]) * (rects[at + 3] - rects[at + 1]);
    }
  }

  /// The strings of the balloons.
  @override
  void drawPath(Path path, Paint paint) => calls += 1;

  @override
  void save() {}
  @override
  void restore() {}
  @override
  void translate(double dx, double dy) {}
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
}
