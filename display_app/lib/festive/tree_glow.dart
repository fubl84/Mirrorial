import 'dart:math' as math;

/// How far the decorated tree is lit. Its lamps come on from the lowest to the highest, then the star.
///
/// Heights are parts of the tree: 0 is its foot and the snow around it, 1 is the star and all above.
class TreeGlow {
  final double lamps;
  final double star;

  const TreeGlow({required this.lamps, required this.star});

  static const dark = TreeGlow(lamps: 0, star: 0);
  static const lit = TreeGlow(lamps: 1, star: 1);

  bool get isDark => lamps == 0 && star == 0;
  bool get isLit => lamps == 1 && star == 1;

  /// The light at a height, from 0 to 1. The snow gets brighter with every lamp.
  double at(double height) {
    final boughs = _smooth(_risen(height));
    final fromTheGround = lamps + (boughs - lamps) * _smooth(height / 0.12);
    return fromTheGround + (star - fromTheGround) * _smooth((height - 0.86) / 0.1);
  }

  /// A lamp shines up for a moment when it comes on.
  double flashAt(double height) => math.sin(math.pi * (height < 0.9 ? _risen(height) : star));

  double _risen(double height) {
    const soft = 0.12;
    return ((lamps * (0.9 + soft) - height) / soft).clamp(0.0, 1.0);
  }

  static double _smooth(double part) {
    final t = part.clamp(0.0, 1.0);
    return t * t * (3 - 2 * t);
  }
}
