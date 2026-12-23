import 'dart:typed_data';
import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/look.dart';
import 'package:mirrorial_display/festive/looks/night_village/night_village.dart';
import 'package:mirrorial_display/festive/looks/paper_lantern/paper_lantern.dart';

/// What the mirror expects of every look.
const _mirror = Size(1080, 1920), _strip = Size(1080, 240);

/// The brightness of each point, 0 to 255, on black glass.
typedef Glass = ({Uint8List light, int width});

Future<Glass> drawn(Size size, void Function(Canvas canvas) paint) async {
  final recorder = PictureRecorder();
  final canvas = Canvas(recorder)..drawColor(const Color(0xFF000000), BlendMode.src);
  paint(canvas);
  final picture = recorder.endRecording();
  final image = await picture.toImage(size.width.round(), size.height.round());
  final bytes = (await image.toByteData())!;
  image.dispose();
  picture.dispose();
  final light = Uint8List(bytes.lengthInBytes ~/ 4);
  for (var i = 0; i < light.length; i++) {
    light[i] = [for (var channel = 0; channel < 3; channel++) bytes.getUint8(4 * i + channel)].reduce((a, b) => a > b ? a : b);
  }
  return (light: light, width: size.width.round());
}

/// The light in a place, all points together.
int lightIn(Glass glass, Rect place) {
  var sum = 0;
  for (var y = place.top.round(); y < place.bottom.round(); y++) {
    for (var x = place.left.round(); x < place.right.round(); x++) {
      sum += glass.light[y * glass.width + x];
    }
  }
  return sum;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  for (final (name, create) in <(String, ChristmasLook Function())>[('night village', NightVillage.new), ('paper lantern', PaperLantern.new)]) {
    group(name, () {
      late ChristmasLook look;
      setUp(() => look = create());
      tearDown(() => look.dispose());

      test('appears slowly: nothing at first, half of its light in the middle', () async {
        final parts = {
          _strip: look.paintScene,
          _mirror: look.paintSnow,
          const Size(1080, 56): look.paintLights,
        };
        for (final MapEntry(key: size, value: paint) in parts.entries) {
          final [none, half, all] = [
            for (final shown in [0.0, 0.5, 1.0]) lightIn(await drawn(size, (canvas) => paint(canvas, size, 3, shown: shown)), Offset.zero & size),
          ];
          expect(none, 0);
          expect(all, greaterThan(10000));
          expect(half / all, closeTo(0.5, 0.1), reason: '$size');
        }
      });

      test('no flake is on a word or right beside it, and it snows as before everywhere else', () async {
        const words = [Rect.fromLTRB(100, 200, 700, 260), Rect.fromLTRB(300, 900, 900, 1300)];
        var near = 0, away = 0, before = 0;
        for (var seconds = 0.0; seconds < 40; seconds += 4) {
          final snow = await drawn(_mirror, (canvas) => look.paintSnow(canvas, _mirror, seconds, words: words));
          final all = await drawn(_mirror, (canvas) => look.paintSnow(canvas, _mirror, seconds));
          for (final word in words) {
            near += lightIn(snow, word.inflate(3));
            before += lightIn(all, word.inflate(3));
          }
          const field = Rect.fromLTRB(0, 1400, 1080, 1920);
          expect(lightIn(snow, field), lightIn(all, field));
          away += lightIn(snow, field);
        }
        expect(before, greaterThan(5000), reason: 'there would be some');
        expect(near / before, lessThan(0.01));
        expect(away, greaterThan(5000));
      });
    });
  }
}
