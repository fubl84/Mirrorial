import '../../look.dart';
import 'light_string.dart';
import 'snowfall.dart';
import 'winter_scene.dart';

/// A simple look until a better one is chosen. It shows how one is plugged in.
ChristmasLook plainChristmas() {
  final lights = LightString();
  final snow = Snowfall();
  final scene = WinterScene();
  return ChristmasLook(
    lights: lights.paint,
    snow: snow.paint,
    prepareScene: scene.prepare,
    scene: scene.paint,
    dispose: () {
      lights.dispose();
      snow.dispose();
      scene.dispose();
    },
  );
}
