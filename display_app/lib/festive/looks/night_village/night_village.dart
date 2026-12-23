/// A quiet winter night: hills in the moonlight, a small village far away, a snowman and one tree that glows.
library;

import 'dart:ui';

import '../../greeting.dart';
import '../../look.dart';
import '../../tree_glow.dart';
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
  final _greeting = Greeting(const (
    gold: [Color(0xFFFFF6DC), Color(0xFFFFD07A), Color(0xFFE79A45)],
    edge: Color(0xFF7A4212),
    glow: Color(0xFFFFA53C),
  ));

  @override
  void paintScene(Canvas canvas, Size size, double seconds, {double shown = 1, TreeGlow tree = TreeGlow.lit}) =>
      _scene.paint(canvas, size, seconds, shown: shown, tree: tree);

  @override
  void paintSnow(Canvas canvas, Size size, double seconds, {double shown = 1, List<Rect> words = const []}) =>
      _snow.paint(canvas, size, seconds, shown: shown, words: words);

  @override
  void paintGreeting(Canvas canvas, Size size, double seconds, String text, {double shown = 1, double written = 1}) =>
      _greeting.paint(canvas, size, seconds, text, shown: shown, written: written);

  @override
  void paintLights(Canvas canvas, Size size, double seconds, {double shown = 1}) => _lights.paint(canvas, size, seconds, shown: shown);

  @override
  void dispose() {
    _scene.dispose();
    _snow.dispose();
    _lights.dispose();
    _greeting.dispose();
  }
}
