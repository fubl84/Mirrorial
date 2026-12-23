import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/looks/night_village/night_village.dart';

import '../../support/display.dart';
import 'mirror.dart';

/// Not a test: draws the look on a whole mirror for people to look at, and a film of ten seconds.
///
/// SHOTS=/some/folder flutter test test/festive/night_village/shots.dart
/// The film needs ffmpeg. FILM=0 leaves it out.
final _folder = Platform.environment['SHOTS'];

Future<void> _save(WidgetTester tester, ui.Image image, String name) => tester.runAsync(() async {
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      File('$_folder/$name.png').writeAsBytesSync(bytes!.buffer.asUint8List());
      image.dispose();
    });

ui.Image _draw(Size size, double zoom, void Function(Canvas canvas) paint) {
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder)..drawColor(const Color(0xFF000000), BlendMode.src);
  canvas.scale(zoom);
  paint(canvas);
  return recorder.endRecording().toImageSync((size.width * zoom).round(), (size.height * zoom).round());
}

void main() {
  if (_folder == null) return;
  setUpAll(() async {
    await prepareDisplay();
    await loadIcons();
    Directory(_folder!).createSync(recursive: true);
  });

  for (final (name, size) in const [('mirror_1080x1920', Size(1080, 1920)), ('mirror_1920x1080', Size(1920, 1080))]) {
    testMirror(name, (tester) async {
      final key = await pumpFestiveMirror(tester, size, FestiveClock(3.4));
      await _save(tester, pictureOf(key), name);
    });
  }

  testWidgets('details', (tester) async {
    // The parts alone, three times as large, prepared at that size.
    const strip = Size(1080, 240);
    final scene = WinterScene()..prepare(strip, pixelRatio: 3);
    final string = LightString()..prepare(const Size(1080, 50), pixelRatio: 3);
    await _save(tester, _draw(strip, 3, (canvas) => scene.paint(canvas, strip, 3.4)), 'detail_scene');
    await _save(tester, _draw(const Size(1080, 60), 3, (canvas) => string.paint(canvas, const Size(1080, 50), 3.4)), 'detail_string');
    scene.dispose();
    string.dispose();
  });

  testMirror('film', skip: Platform.environment['FILM'] == '0', (tester) async {
    const rate = 20;
    final clock = FestiveClock(0);
    final key = await pumpFestiveMirror(tester, const Size(1080, 1920), clock);
    final ffmpeg = (await tester.runAsync(() => Process.start('ffmpeg', [
          ...['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '1080x1920', '-r', '$rate', '-i', '-'],
          ...[
            '-vf',
            'scale=540:960:flags=area',
            '-c:v',
            'libx264',
            '-crf',
            '15',
            '-preset',
            'slow',
            '-pix_fmt',
            'yuv420p',
            '-movflags',
            '+faststart',
            '$_folder/film.mp4'
          ],
        ])))!;
    for (var frame = 0; frame < rate * 10; frame++) {
      clock.value = frame / rate;
      await tester.pump(const Duration(milliseconds: 1000 ~/ rate));
      final image = pictureOf(key);
      await tester.runAsync(() async {
        ffmpeg.stdin.add((await image.toByteData())!.buffer.asUint8List());
        await ffmpeg.stdin.flush();
        image.dispose();
      });
    }
    expect(
        await tester.runAsync(() async {
          await ffmpeg.stdin.close();
          return ffmpeg.exitCode;
        }),
        0);
  });
}
