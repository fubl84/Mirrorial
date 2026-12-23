import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mirrorial_display/festive/festive.dart';
import 'package:mirrorial_display/festive/look.dart';
import 'package:mirrorial_display/festive/tree_glow.dart';

/// Shows which layer is in front of which, and counts what the mirror asks a look for.
class PlainLook implements ChristmasLook {
  static const landscape = Color(0xFF0000FF), snow = Color(0xFF00FF00), lights = Color(0xFFFF0000);

  int made = 0, disposed = 0, painted = 0;
  List<Rect> words = const [];
  TreeGlow? tree;
  (String, double)? greeting;

  late final Override plugIn = christmasLookProvider.overrideWith((ref) {
    made += 1;
    ref.onDispose(dispose);
    return this;
  });

  void _fill(Canvas canvas, Rect place, Color color, double shown) => canvas.drawRect(place, Paint()..color = color.withValues(alpha: shown));

  @override
  void paintScene(Canvas canvas, Size size, double seconds, {double shown = 1, TreeGlow tree = TreeGlow.lit}) {
    this.tree = tree;
    _fill(canvas, Offset.zero & size, landscape, shown);
  }

  /// One flake over the left half of the mirror.
  @override
  void paintSnow(Canvas canvas, Size size, double seconds, {double shown = 1, List<Rect> words = const []}) {
    painted += 1;
    this.words = words;
    _fill(canvas, Offset.zero & Size(size.width / 2, size.height), snow, shown);
  }

  @override
  void paintGreeting(Canvas canvas, Size size, double seconds, String text, {double shown = 1, double written = 1}) =>
      greeting = (text, shown * written);

  @override
  void paintLights(Canvas canvas, Size size, double seconds, {double shown = 1}) => _fill(canvas, Offset.zero & size, lights, shown);

  @override
  void dispose() => disposed += 1;
}
