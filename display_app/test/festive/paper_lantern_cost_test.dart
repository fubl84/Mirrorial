import 'dart:ui';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/looks/paper_lantern/paper_lantern.dart';

/// Counts what is drawn instead of drawing it. Any other call fails the test.
class CountingCanvas implements Canvas {
  final List<String> calls = [];
  double pixels = 0;

  @override
  void drawImage(Image image, Offset offset, Paint paint) {
    calls.add('drawImage');
    pixels += image.width * image.height;
  }

  @override
  void drawRawAtlas(Image atlas, Float32List transforms, Float32List rects, Int32List? colors, BlendMode? blendMode, Rect? cullRect, Paint paint) {
    calls.add('drawRawAtlas');
    for (var at = 0; at < rects.length; at += 4) {
      final scaleSquared = transforms[at] * transforms[at] + transforms[at + 1] * transforms[at + 1];
      pixels += scaleSquared * (rects[at + 2] - rects[at]) * (rects[at + 3] - rects[at + 1]);
    }
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => fail('unexpected ${invocation.memberName}');
}

const screen = Size(1080, 1920);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  final string = LightString();
  final snow = Snowfall();
  final scene = WinterScene();
  tearDownAll(() {
    string.dispose();
    snow.dispose();
    scene.dispose();
  });

  void paintAll(Canvas canvas, double seconds) {
    scene.paint(canvas, const Size(1080, 240), seconds);
    snow.paint(canvas, screen, seconds);
    string.paint(canvas, const Size(1080, 56), seconds);
  }

  test('one picture is six draw calls that touch less than a third of the screen, without a layer, a blur or a path', () {
    paintAll(Canvas(PictureRecorder()), 0);
    final canvas = CountingCanvas();
    paintAll(canvas, 3);
    final share = canvas.pixels / (screen.width * screen.height);
    debugPrint('paper lantern: ${canvas.calls.length} draw calls, ${(100 * share).round()} % of the pixels of the screen');
    expect(share, lessThan(0.33));
    expect(canvas.calls, ['drawImage', 'drawRawAtlas', 'drawRawAtlas', 'drawImage', 'drawRawAtlas', 'drawRawAtlas']);
  });

  // The numbers are for people. A limit on them would fail whenever the computer is busy.
  test('time of one picture, next to a black one', () async {
    Picture record(void Function(Canvas canvas) draw) {
      final recorder = PictureRecorder();
      final canvas = Canvas(recorder)..drawColor(const Color(0xFF000000), BlendMode.src);
      draw(canvas);
      return recorder.endRecording();
    }

    Future<double> raster(Picture picture) async {
      final watch = Stopwatch()..start();
      final image = await picture.toImage(screen.width.round(), screen.height.round());
      final time = watch.elapsedMicroseconds / 1000;
      image.dispose();
      return time;
    }

    String spread(List<double> times) {
      times.sort();
      return '${times[times.length ~/ 2].toStringAsFixed(2)} ms (${times[times.length ~/ 10].toStringAsFixed(2)} to ${times[times.length * 9 ~/ 10].toStringAsFixed(2)})';
    }

    final first = Stopwatch()..start();
    record((canvas) => paintAll(canvas, 0)).dispose();
    final firstRecord = first.elapsedMicroseconds / 1000;

    final recording = <double>[], full = <double>[], empty = <double>[];
    for (var index = 0; index < 80; index++) {
      final watch = Stopwatch()..start();
      final picture = record((canvas) => paintAll(canvas, index / 18));
      recording.add(watch.elapsedMicroseconds / 1000);
      final nothing = record((canvas) {});
      final (withLook, without) = (await raster(picture), await raster(nothing));
      if (index >= 20) {
        full.add(withLook);
        empty.add(without);
      }
      picture.dispose();
      nothing.dispose();
    }
    debugPrint('paper lantern, median (10 to 90 %) of ${full.length} pictures of 1080 x 1920:');
    debugPrint('  first picture, with drawing the paper: ${firstRecord.toStringAsFixed(1)} ms to record');
    debugPrint('  record: ${spread(recording.sublist(20))}');
    debugPrint('  raster: ${spread(full)}, only black: ${spread(empty)}');
  });
}
