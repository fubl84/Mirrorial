import 'dart:ffi' show Abi;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/looks/night_village/night_village.dart';

/// The pictures are only compared where they were drawn, like those of the brief.
final _drawsTheSame = FlutterVersion.version == '3.38.4' && Abi.current() == Abi.linuxX64;

const _strip = Size(1080, 240);
const _string = Size(1080, 46);
const _mirror = Size(1080, 1920);

typedef _Paint = void Function(Canvas canvas, Size size, double seconds);

/// Each part of the look with the size it has on the mirror, new for every call.
Map<String, (Size, _Paint, void Function())> _parts() {
  final string = LightString(), snow = Snowfall(), scene = WinterScene();
  return {
    'string': (_string, string.paint, string.dispose),
    'snow': (_mirror, snow.paint, snow.dispose),
    'scene': (_strip, scene.paint, scene.dispose),
  };
}

ui.Image _show(_Paint paint, Size size, double seconds, {Size? on, Color? behind}) {
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder);
  if (behind != null) canvas.drawColor(behind, BlendMode.src);
  paint(canvas, size, seconds);
  final picture = recorder.endRecording();
  final area = on ?? size;
  final image = picture.toImageSync(area.width.round(), area.height.round());
  picture.dispose();
  return image;
}

Future<Uint8List> _pixels(WidgetTester tester, _Paint paint, Size size, double seconds, {Size? on, Color? behind}) async {
  final image = _show(paint, size, seconds, on: on, behind: behind);
  final data = await tester.runAsync(image.toByteData);
  image.dispose();
  return data!.buffer.asUint8List();
}

void main() {
  group('pictures', () {
    void picture(String name, Size size, _Paint Function() part) => testWidgets(name, (tester) async {
          final image = _show(part(), size, 3.4, behind: const Color(0xFF000000));
          await expectLater(image, matchesGoldenFile('goldens/$name.png'));
          image.dispose();
        }, skip: !_drawsTheSame);

    picture('scene_1080', _strip, () => WinterScene().paint);
    picture('scene_1920', const Size(1920, 210), () => WinterScene().paint);
    picture('string_1080', const Size(1080, 80), () => (canvas, size, seconds) => LightString().paint(canvas, _string, seconds));
    picture('snow_540', const Size(540, 960), () => Snowfall().paint);
  });

  testWidgets('the same second gives the same picture, another second another one', (tester) async {
    for (final name in _parts().keys) {
      final (size, paint, _) = _parts()[name]!;
      final (_, again, _) = _parts()[name]!;
      final first = await _pixels(tester, paint, size, 5);
      expect(await _pixels(tester, paint, size, 6.5), isNot(first), reason: '$name stands still');
      expect(await _pixels(tester, paint, size, 5), first, reason: '$name depends on what it showed before');
      expect(await _pixels(tester, again, size, 5), first, reason: '$name depends on its instance');
    }
  });

  testWidgets('the string leaves the words below it alone', (tester) async {
    for (final seconds in [0.0, 2.5, 5.0, 9.0]) {
      final bytes =
          await _pixels(tester, LightString().paint, _string, seconds, on: const Size(1080, 143), behind: const Color(0xFF000000));
      int brightest(int from, int to) =>
          bytes.sublist(from * 1080 * 4, to * 1080 * 4).indexed.where((b) => b.$1 % 4 != 3).fold(0, (most, b) => b.$2 > most ? b.$2 : most);
      expect(brightest(0, 46), greaterThan(200));
      expect(brightest(46, 143), lessThan(90), reason: 'only a glow may reach below the string');
      expect(brightest(58, 143), lessThan(40), reason: 'the digits of the clock begin here');
    }
  });

  testWidgets('the scene begins without an edge and covers the full width', (tester) async {
    for (final size in const [_strip, Size(1920, 210), Size(720, 200)]) {
      final bytes = await _pixels(tester, WinterScene().paint, size, 1);
      final wide = size.width.round();
      int alpha(int x, int y) => bytes[(y * wide + x) * 4 + 3];
      expect([for (var x = 0; x < wide; x++) alpha(x, 0)], everyElement(lessThan(26)), reason: '$size');
      expect([for (var x = 0; x < wide; x++) alpha(x, size.height.round() - 1)], everyElement(greaterThan(240)), reason: '$size');
    }
  });

  testWidgets('the snow is light: hardly anything of the glass is covered', (tester) async {
    for (final seconds in [0.0, 40.0, 4000.0, 400000.0]) {
      final bytes = await _pixels(tester, Snowfall().paint, _mirror, seconds);
      var covered = 0, brightest = 0;
      for (var i = 3; i < bytes.length; i += 4) {
        if (bytes[i] > 40) covered++;
        if (bytes[i] > brightest) brightest = bytes[i];
      }
      expect(covered, greaterThan(500), reason: 'it still snows after $seconds seconds');
      expect(covered / (1080 * 1920), lessThan(0.005));
      expect(brightest, lessThan(190), reason: 'a flake must not look like a letter');
    }
  });

  testWidgets('a frame makes no new pictures, and dispose() gives all of them back', (tester) async {
    var alive = 0, made = 0;
    final onCreate = ui.Image.onCreate, onDispose = ui.Image.onDispose;
    ui.Image.onCreate = (_) {
      alive++;
      made++;
    };
    ui.Image.onDispose = (_) => alive--;
    try {
      final parts = _parts();
      void frame(double seconds) {
        for (final (size, paint, _) in parts.values) {
          final recorder = ui.PictureRecorder();
          paint(Canvas(recorder), size, seconds);
          recorder.endRecording().dispose();
        }
      }

      frame(0);
      final kept = made;
      expect(kept, greaterThan(0));
      for (var i = 1; i < 40; i++) {
        frame(i / 20);
      }
      expect(made, kept);
      for (final (_, _, dispose) in parts.values) {
        dispose();
      }
      expect(alive, 0);
    } finally {
      ui.Image.onCreate = onCreate;
      ui.Image.onDispose = onDispose;
    }
  });

  testWidgets('a frame of the whole look is five draw calls', (tester) async {
    final calls = <String, int>{};
    for (final MapEntry(key: name, value: (size, paint, _)) in _parts().entries) {
      final canvas = _CountingCanvas();
      paint(canvas, size, 0);
      canvas.calls.clear();
      paint(canvas, size, 1);
      expect(canvas.calls.where((call) => call.contains('saveLayer') || call.contains('drawPath')), isEmpty, reason: name);
      calls[name] = canvas.calls.length;
    }
    expect(calls, {'string': 2, 'snow': 1, 'scene': 2});
  });
}

/// Counts what reaches the canvas.
class _CountingCanvas implements Canvas {
  final List<String> calls = [];

  @override
  dynamic noSuchMethod(Invocation invocation) {
    calls.add('${invocation.memberName}');
    return null;
  }
}
