/// A quiet winter night: hills in the moonlight, a small village far away, a snowman and one tree that glows.
library;

import 'dart:ui';

import '../../look.dart';
import 'light_string.dart';
import 'snowfall.dart';
import 'winter_scene.dart';

export 'light_string.dart' show LightString;
export 'snowfall.dart' show Snowfall;
export 'winter_scene.dart' show WinterScene;

class NightVillage implements ChristmasLook {
  final _scene = WinterScene();
  final _snow = Snowfall();
  final _lights = LightString();

  @override
  void paintScene(Canvas canvas, Size size, double seconds, {double shown = 1}) => _scene.paint(canvas, size, seconds, shown: shown);

  @override
  void paintSnow(Canvas canvas, Size size, double seconds, {double shown = 1, List<Rect> words = const []}) =>
      _snow.paint(canvas, size, seconds, shown: shown, words: words);

  @override
  void paintLights(Canvas canvas, Size size, double seconds, {double shown = 1}) => _lights.paint(canvas, size, seconds, shown: shown);

  @override
  void dispose() {
    _scene.dispose();
    _snow.dispose();
    _lights.dispose();
  }
}
