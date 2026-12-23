import 'dart:ffi' show Abi;
import 'dart:ui';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/looks/paper_lantern/paper_lantern.dart';

/// As in brief_golden_test.dart: other versions and systems draw a little differently.
final drawsTheSame = FlutterVersion.version == '3.38.4' && Abi.current() == Abi.linuxX64;

typedef Draw = void Function(Canvas canvas, Size size, double seconds);

final parts = <String, ({Draw paint, void Function() dispose}) Function()>{
  'string of lights': () {
    final string = LightString();
    return (paint: string.paint, dispose: string.dispose);
  },
  'snowfall': () {
    final snow = Snowfall();
    return (paint: snow.paint, dispose: snow.dispose);
  },
  'winter scene': () {
    final scene = WinterScene();
    return (paint: scene.paint, dispose: scene.dispose);
  },
};

Future<Image> draw(Draw paint, Size size, double seconds, {Size? canvasSize}) async {
  final recorder = PictureRecorder();
  final canvas = Canvas(recorder)..drawColor(const Color(0xFF000000), BlendMode.src);
  paint(canvas, size, seconds);
  final picture = recorder.endRecording();
  final image = await picture.toImage((canvasSize ?? size).width.round(), (canvasSize ?? size).height.round());
  picture.dispose();
  addTearDown(image.dispose);
  return image;
}

Future<Uint8List> pixels(Draw paint, Size size, double seconds, {Size? canvasSize}) async {
  final image = await draw(paint, size, seconds, canvasSize: canvasSize);
  return (await image.toByteData())!.buffer.asUint8List();
}

/// The brightest channel of the rows from [top] to [bottom].
int brightest(Uint8List pixels, double width, int top, int bottom) {
  var most = 0;
  for (var index = top * width.round() * 4; index < bottom * width.round() * 4; index++) {
    if (index % 4 != 3 && pixels[index] > most) {
      most = pixels[index];
    }
  }
  return most;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  for (final MapEntry(key: name, value: create) in parts.entries) {
    group(name, () {
      const size = Size(1080, 240);

      test('draws the same picture for the same seconds and moves on afterwards', () async {
        final (first, second) = (create(), create());
        addTearDown(first.dispose);
        addTearDown(second.dispose);
        final at3 = await pixels(first.paint, size, 3);
        expect(await pixels(first.paint, size, 4), isNot(at3));
        expect(await pixels(first.paint, size, 3), at3);
        expect(await pixels(second.paint, size, 3), at3);
      });

      test('draws on small and large screens, and nothing on an empty one', () async {
        final part = create();
        addTearDown(part.dispose);
        for (final size in const [Size(320, 60), Size(1080, 200), Size(1920, 135), Size(480, 800)]) {
          expect(brightest(await pixels(part.paint, size, 3), size.width, 0, size.height.round()), greaterThan(60), reason: '$size');
        }
        part.paint(Canvas(PictureRecorder()), Size.zero, 3);
        part.paint(Canvas(PictureRecorder()), const Size(1080, 0), 3);
      });

      test('keeps its pictures from one second to the next and lets go of all of them', () async {
        final open = <Image>{};
        Image.onCreate = open.add;
        Image.onDispose = open.remove;
        addTearDown(() => Image.onCreate = Image.onDispose = null);
        final part = create();
        void paint(Size size, double seconds) => part.paint(Canvas(PictureRecorder()), size, seconds);

        paint(size, 1);
        final kept = {...open};
        expect(kept, isNotEmpty);
        expect(kept.fold(0, (bytes, image) => bytes + image.width * image.height * 4), lessThan(1.5 * 1024 * 1024));
        paint(size, 2);
        expect(open, kept);

        paint(const Size(1920, 240), 2);
        expect(open.intersection(kept), isEmpty);
        part.dispose();
        expect(open, isEmpty);
      });
    });
  }

  test('the lamps of the string stay in its height, so they never cover the time: below is only their glow', () async {
    final string = LightString();
    addTearDown(string.dispose);
    for (final width in const [1080.0, 1920.0]) {
      for (var seconds = 0.0; seconds < 12; seconds += 1.7) {
        final picture = await pixels(string.paint, Size(width, 56), seconds, canvasSize: Size(width, 120));
        expect(brightest(picture, width, 0, 56), greaterThan(200));
        expect(brightest(picture, width, 56, 120), lessThan(90), reason: 'at $seconds s, $width wide');
      }
    }
  });

  group('pictures', () {
    void picture(String name, Size size, String part, {Size? canvasSize}) => test(name, () async {
          final drawn = parts[part]!();
          addTearDown(drawn.dispose);
          await expectLater(await draw(drawn.paint, size, 3, canvasSize: canvasSize), matchesGoldenFile('goldens/paper_lantern_$name.png'));
        }, skip: !drawsTheSame);

    picture('string', const Size(1080, 56), 'string of lights', canvasSize: const Size(1080, 100));
    picture('snow', const Size(1080, 1920), 'snowfall');
    picture('scene', const Size(1080, 240), 'winter scene');
    picture('scene_wide', const Size(1920, 135), 'winter scene');
  });
}
