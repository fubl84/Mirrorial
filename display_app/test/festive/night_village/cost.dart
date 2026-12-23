import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/looks/night_village/night_village.dart';

/// Not a test: what one picture of the look costs on this computer, next to an empty layer.
///
/// flutter test test/festive/night_village/cost.dart
/// The times are those of the software renderer of flutter test, which sets up every sprite of a batch one by one (about
/// 0.04 ms each). A graphics chip draws the batch in one go. For the mirror, look at the draw calls and the filled share.
void main() {
  testWidgets('cost of one picture', (tester) async {
    const mirror = Size(1080, 1920), strip = Size(1080, 240), band = Size(1080, 46);
    final string = LightString(), snow = Snowfall(), scene = WinterScene();
    final parts = <String, void Function(Canvas, double)>{
      'empty layer': (canvas, seconds) {},
      // An empty picture never becomes a surface. A single dot does, so this is the floor for the parts below.
      'one dot': (canvas, seconds) => canvas.drawRect(const Rect.fromLTWH(5, 5, 1, 1), Paint()..color = const Color(0xFF808080)),
      'string': (canvas, seconds) => string.paint(canvas, band, seconds),
      'snow': (canvas, seconds) => snow.paint(canvas, mirror, seconds),
      'scene': (canvas, seconds) {
        canvas.translate(0, mirror.height - strip.height);
        scene.paint(canvas, strip, seconds);
      },
    };
    parts['whole look'] = (canvas, seconds) {
      for (final name in ['string', 'snow', 'scene']) {
        parts[name]!(canvas, seconds);
      }
    };
    await tester.runAsync(() async {
      final watch = Stopwatch()..start();
      scene.prepare(strip);
      debugPrint('prepare the scene once, on the UI thread: ${watch.elapsedMilliseconds} ms');
      watch.reset();
      final first = ui.PictureRecorder();
      parts['whole look']!(Canvas(first), 0);
      final picture = first.endRecording();
      (await picture.toImage(1080, 1920)).dispose();
      debugPrint('the first picture after that: ${watch.elapsedMilliseconds} ms');

      final record = {for (final name in parts.keys) name: <double>[]};
      final raster = {for (final name in parts.keys) name: <double>[]};
      const rounds = 9, frames = 30;
      for (var round = 0; round < rounds; round++) {
        for (final MapEntry(key: name, value: paint) in parts.entries) {
          var recording = 0, drawing = 0;
          for (var i = 0; i < frames; i++) {
            watch.reset();
            final recorder = ui.PictureRecorder();
            paint(Canvas(recorder), 1 + (round * frames + i) / 20);
            final picture = recorder.endRecording();
            recording += watch.elapsedMicroseconds;
            watch.reset();
            final image = await picture.toImage(1080, 1920);
            drawing += watch.elapsedMicroseconds;
            image.dispose();
            picture.dispose();
          }
          record[name]!.add(recording / frames / 1000);
          raster[name]!.add(drawing / frames / 1000);
        }
      }
      String sum(List<double> times) {
        times.sort();
        return '${times[times.length ~/ 2].toStringAsFixed(3)} ms (${times.first.toStringAsFixed(3)} to ${times.last.toStringAsFixed(3)})';
      }

      for (final name in parts.keys) {
        final fill = _Fill();
        parts[name]!(fill, 1);
        debugPrint(
            '${name.padRight(12)} ${fill.calls} draw calls, ${(fill.area / (1080 * 1920) * 100).toStringAsFixed(1)} % of the screen filled, '
            'record ${sum(record[name]!)}, raster ${sum(raster[name]!)}');
      }
    });
  });
}

/// Adds up the pixels that the graphics chip has to fill. On a small chip they are what counts.
class _Fill implements Canvas {
  int calls = 0;
  double area = 0;

  @override
  void drawImageRect(ui.Image image, Rect src, Rect dst, Paint paint) {
    calls++;
    area += dst.width * dst.height;
  }

  @override
  void drawRawAtlas(
      ui.Image atlas, Float32List transforms, Float32List rects, Int32List? colors, BlendMode? blendMode, Rect? cullRect, Paint paint) {
    calls++;
    for (var i = 0; i < rects.length; i += 4) {
      final scale = transforms[i] * transforms[i] + transforms[i + 1] * transforms[i + 1];
      area += (rects[i + 2] - rects[i]) * (rects[i + 3] - rects[i + 1]) * scale;
    }
  }

  @override
  void drawRect(Rect rect, Paint paint) {
    calls++;
    area += rect.width * rect.height;
  }

  @override
  void translate(double dx, double dy) {}

  @override
  dynamic noSuchMethod(Invocation invocation) => throw UnsupportedError('${invocation.memberName}');
}
