import 'dart:math' as math;
import 'dart:ui';

import '../../tree_glow.dart';
import 'palette.dart';
import 'sprites.dart';

enum LightKind {
  gold,
  red,
  green,
  window,
  star,
  pool;

  Sprite sprite(double unit) => switch (this) {
        gold => Sprite.glow(13 * unit, Palette.gold, core: const Color(0xFFFFF3D6)),
        red => Sprite.glow(13 * unit, Palette.red, core: const Color(0xFFFFD9C8)),
        green => Sprite.glow(13 * unit, Palette.green, core: const Color(0xFFE2FFE6)),
        window => Sprite.glow(12 * unit, Palette.goldPaper),
        star => Sprite.glow(46 * unit, const Color(0xFFFFB654)),
        pool => Sprite.glow(60 * unit, Palette.goldPaper),
      };

  /// The colour of the lamp when it is off.
  Color get paper => switch (this) {
        red => Palette.redPaper,
        green => Palette.greenPaper,
        _ => Palette.goldPaper,
      };
}

/// One light of the scene, [at] in the units of the drawing. It goes slowly between [low] and [high].
class Light {
  final LightKind kind;
  final Offset at;
  final double scale;
  final double low;
  final double high;
  final double period;
  final double own;

  /// Where it is on the tree, from the foot (0) to the star (1). Null for the lights that are always on.
  final double? height;

  const Light(this.kind, this.at, {this.scale = 1, required this.low, required this.high, required this.period, this.own = 0, this.height});

  double levelAt(double seconds, TreeGlow tree) {
    final wave = 0.5 + 0.5 * math.sin(2 * math.pi * seconds / period + own);
    final level = low + (high - low) * wave * wave * (3 - 2 * wave);
    return height == null ? level : level * tree.at(height!) + 0.7 * flashAt(tree);
  }

  double flashAt(TreeGlow tree) => height == null || height == 0 ? 0 : tree.flashAt(height!);
}
