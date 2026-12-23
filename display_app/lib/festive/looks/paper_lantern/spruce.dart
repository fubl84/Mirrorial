import 'dart:math' as math;
import 'dart:ui';

/// A spruce of cut paper that stands on [foot]: skirts of boughs, the lowest first, and the trunk.
class Spruce {
  final Offset foot;
  final double height;
  final double width;
  final List<SpruceSkirt> skirts;
  final Path trunk;

  Spruce._(this.foot, this.height, this.width, this.skirts, this.trunk);

  factory Spruce(
    math.Random random, {
    required Offset foot,
    required double height,
    required double width,
    int count = 5,
    double lean = 0,
    double unevenness = 0.12,
  }) {
    double uneven() => 1 + (random.nextDouble() - 0.5) * 2 * unevenness;
    final trunkHeight = height * 0.07;
    final crown = height - trunkHeight;
    final skirts = <SpruceSkirt>[];
    for (var index = count; index >= 1; index--) {
      final share = index / count;
      final bottom = -trunkHeight - crown * (1 - math.pow(share, 0.92));
      final top = index == 1 ? -height : -trunkHeight - crown * (1 - math.pow((index - 1.55).clamp(0.08, count) / count, 0.92));
      final half = width / 2 * math.pow(share, 0.86);
      skirts.add(SpruceSkirt._(
        random,
        peak: foot + Offset(lean * -top / height, top),
        left: foot + Offset(lean * -bottom / height - half * uneven(), bottom + height * 0.012 * (random.nextDouble() - 0.5)),
        right: foot + Offset(lean * -bottom / height + half * uneven(), bottom + height * 0.012 * (random.nextDouble() - 0.5)),
        sag: crown / count * 0.30,
        teeth: math.max(3, (3 + share * 4).round()),
      ));
    }
    // Clockwise like the skirts and the hills: paper that overlaps adds up instead of leaving a hole.
    final trunk = Path()
      ..moveTo(foot.dx - width * 0.045, foot.dy - trunkHeight * 2)
      ..lineTo(foot.dx + width * 0.045, foot.dy - trunkHeight * 2)
      ..lineTo(foot.dx + width * 0.055, foot.dy + 2)
      ..lineTo(foot.dx - width * 0.055, foot.dy + 2)
      ..close();
    return Spruce._(foot, height, width, skirts, trunk);
  }

  void addTo(Path path) {
    path.addPath(trunk, Offset.zero);
    for (final skirt in skirts) {
      path.addPath(skirt.path, Offset.zero);
    }
  }
}

/// One layer of boughs: hangs in a soft curve from [peak] to both ends, with drooping teeth below.
class SpruceSkirt {
  final Offset peak;
  final Offset left;
  final Offset right;
  final double sag;
  final Path path;

  /// The points of the teeth from left to right, without the two ends.
  final List<Offset> teeth;

  SpruceSkirt._raw(this.peak, this.left, this.right, this.sag, this.path, this.teeth);

  factory SpruceSkirt._(
    math.Random random, {
    required Offset peak,
    required Offset left,
    required Offset right,
    required double sag,
    required int teeth,
  }) {
    final points = [
      for (var index = 1; index < teeth; index++)
        _between(left, right, (index + (random.nextDouble() - 0.5) * 0.3) / teeth, sag * (0.9 + 0.3 * random.nextDouble())),
    ];
    final path = Path()..moveTo(peak.dx, peak.dy);
    _shoulder(path, peak, right);
    var from = right;
    for (final to in [...points.reversed, left]) {
      final middle = Offset.lerp(from, to, 0.5)!;
      path.quadraticBezierTo(middle.dx, math.min(from.dy, to.dy) - sag * 0.28, to.dx, to.dy);
      from = to;
    }
    _shoulderBack(path, left, peak);
    path.close();
    return SpruceSkirt._raw(peak, left, right, sag, path, points);
  }

  static Offset _between(Offset left, Offset right, double share, double sag) =>
      Offset.lerp(left, right, share)! + Offset(0, sag * (1 - math.pow(2 * share - 1, 2)));

  static (Offset, Offset) _controls(Offset peak, Offset end) {
    final width = end.dx - peak.dx;
    final height = end.dy - peak.dy;
    return (peak + Offset(width * 0.24, height * 0.46), peak + Offset(width * 0.66, height * 0.90));
  }

  static void _shoulder(Path path, Offset peak, Offset end) {
    final (first, second) = _controls(peak, end);
    path.cubicTo(first.dx, first.dy, second.dx, second.dy, end.dx, end.dy);
  }

  static void _shoulderBack(Path path, Offset end, Offset peak) {
    final (first, second) = _controls(peak, end);
    path.cubicTo(second.dx, second.dy, first.dx, first.dy, peak.dx, peak.dy);
  }

  /// A point on the upper edge, [side] -1 for left and 1 for right, [share] 0 at the peak and 1 at the end.
  Offset onShoulder(int side, double share) {
    final end = side < 0 ? left : right;
    final (first, second) = _controls(peak, end);
    final rest = 1 - share;
    return peak * (rest * rest * rest) + first * (3 * rest * rest * share) + second * (3 * rest * share * share) + end * (share * share * share);
  }

  /// A point of a garland that hangs across the skirt, [share] 0 at the left end and 1 at the right end.
  Offset onGarland(double share) => _between(onShoulder(-1, 0.72), onShoulder(1, 0.72), share, sag * 0.8);

  /// The snow that lies on the boughs, [depth] thick. It starts at the part [from] of the way out to the ends.
  Path snow(math.Random random, double depth, {double from = 0.46}) {
    final path = Path();
    for (final side in const [-1, 1]) {
      final start = onShoulder(side, from);
      path.moveTo(start.dx, start.dy);
      for (var share = from; share <= 1.0; share += 0.06) {
        final at = onShoulder(side, share);
        path.lineTo(at.dx, at.dy - depth * 0.35 * math.sin((share - from) / (1 - from) * math.pi));
      }
      final end = side < 0 ? left : right;
      path.lineTo(end.dx, end.dy);
      const lobes = 3;
      var last = end;
      for (var lobe = lobes - 1; lobe >= 0; lobe--) {
        final share = from + (1 - from) * lobe / lobes;
        final to = onShoulder(side, share) + Offset(0, lobe == 0 ? 0 : depth * (0.35 + 0.25 * random.nextDouble()));
        final belly = Offset.lerp(last, to, 0.5)! + Offset(-side * depth * 0.1, depth * (0.8 + 0.4 * random.nextDouble()));
        path.quadraticBezierTo(belly.dx, belly.dy, to.dx, to.dy);
        last = to;
      }
      path.close();
    }
    return path;
  }
}
