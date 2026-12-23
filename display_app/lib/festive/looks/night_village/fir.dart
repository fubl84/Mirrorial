import 'dart:math' as math;
import 'dart:ui';

import '../../brush.dart';

/// How a fir stands in the picture: near ones are dark and rich, far ones sink into the blue of the night.
class FirTones {
  final Color needles;
  final Color needlesDeep;
  final Color snowLit;
  final Color snowMid;
  final Color snowShade;

  /// How much snow lies on the boughs. 1 is a heavy load.
  final double load;

  const FirTones({
    required this.needles,
    required this.needlesDeep,
    required this.snowLit,
    required this.snowMid,
    required this.snowShade,
    this.load = 1,
  });

  static const near = FirTones(
    needles: Color(0xFF1B3350),
    needlesDeep: Color(0xFF0A1530),
    snowLit: Color(0xFFB4C5F6),
    snowMid: Color(0xFF7288CF),
    snowShade: Color(0xFF3D4D96),
  );

  static const decorated = FirTones(
    needles: Color(0xFF2F8C5A),
    needlesDeep: Color(0xFF0D3B31),
    snowLit: Color(0xFFF6EFEC),
    snowMid: Color(0xFFCFC6DA),
    snowShade: Color(0xFF7F88C0),
    load: 0.26,
  );

  FirTones into(Color air, double t) => FirTones(
        needles: needles.to(air, t),
        needlesDeep: needlesDeep.to(air, t),
        snowLit: snowLit.to(air, t),
        snowMid: snowMid.to(air, t),
        snowShade: snowShade.to(air, t),
        load: load,
      );
}

/// Half the width of a fir at [t] of its height, 0 at the lowest boughs and 1 at the top.
double firHalfWidth(double height, double spread, double t) => height * (spread * math.pow(1 - t, 0.86) + 0.018);

/// A fir with drooping boughs. [light] is the side of the moon: -1 left, 1 right.
void paintFir(
  Canvas canvas, {
  required Offset foot,
  required double height,
  required int seed,
  required FirTones tones,
  required double light,
  double spread = 0.29,
}) {
  final dice = math.Random(seed);
  double jitter(double by) => 1 + (dice.nextDouble() - 0.5) * 2 * by;
  final tiers = (4 + height / 21).clamp(4, 11).round();
  final step = height * 0.80 / tiers;
  final lean = (dice.nextDouble() - 0.5) * height * 0.03;

  final half = firHalfWidth(height, spread, 0) * 1.2;
  final bounds = Rect.fromLTRB(foot.dx - half, foot.dy - height * 1.02, foot.dx + half, foot.dy + height * 0.06);
  canvas.saveLayer(bounds, Paint());
  canvas.drawRect(
    Rect.fromLTRB(foot.dx - height * 0.022, foot.dy - height * 0.2, foot.dx + height * 0.022, foot.dy),
    Paint()..color = tones.needlesDeep,
  );

  for (var i = 0; i < tiers; i++) {
    final t = i / (tiers - 1);
    final y = foot.dy - height * (0.10 + 0.78 * t);
    final cx = foot.dx + lean * t;
    final half = firHalfWidth(height, spread, t) * (i == 0 ? 0.90 : 1);
    final pairs = height < 34 ? 1 : (1.2 + (1 - t) * 1.9).round();
    // Shadow of the boughs above on the ones below.
    canvas.drawPath(
      strokeThrough([
        Offset(cx, y - step * 1.5),
        Offset(cx + half * 0.55, y - step * 0.1),
        Offset(cx, y + step * 0.35),
        Offset(cx - half * 0.55, y - step * 0.1),
      ], closed: true),
      Paint()..color = tones.needlesDeep,
    );
    for (var p = pairs; p >= 1; p--) {
      final sides = dice.nextBool() ? [-1.0, 1.0] : [1.0, -1.0];
      for (final side in sides) {
        final reach = pairs == 1 ? 1.0 : mix(0.30, 1, (p - 1) / (pairs - 1));
        final out = side * half * reach * jitter(0.09);
        final droop = step * mix(0.72, 0.42, reach) * jitter(0.25);
        _paintBough(
          canvas,
          root: Offset(cx + out * 0.06, y - step * mix(0.72, 0.62, reach)),
          tip: Offset(cx + out, y + droop),
          breadth: (step * 0.62 + half * 0.13) * jitter(0.12),
          lit: (0.5 + 0.5 * side * light * (0.4 + 0.6 * reach)).clamp(0.0, 1.0),
          tones: tones,
          dice: dice,
        );
      }
    }
    // One bough points at us and closes the gap in front of the trunk.
    final side = i.isEven ? 1 : -1;
    _paintBough(
      canvas,
      root: Offset(cx - side * half * 0.05, y - step * 0.80),
      tip: Offset(cx + side * half * 0.13 * jitter(0.5), y + step * 0.62 * jitter(0.15)),
      breadth: (step * 0.70 + half * 0.16) * jitter(0.12),
      lit: 0.62,
      tones: tones,
      dice: dice,
    );
  }

  // The shoot at the very top, with its own cap of snow.
  final top = Offset(foot.dx + lean, foot.dy - height);
  canvas.drawPath(
    strokeThrough([
      top,
      top + Offset(height * 0.018, height * 0.07),
      top + Offset(0, height * 0.13),
      top + Offset(-height * 0.018, height * 0.07),
    ], closed: true, tension: 0.4),
    Paint()..color = tones.snowMid.to(tones.snowLit, 0.5),
  );

  // The side away from the moon and the foot sink into the night.
  final dark = tones.needlesDeep;
  canvas
    ..drawRect(
      bounds,
      Paint()
        ..blendMode = BlendMode.srcATop
        ..shader = Gradient.linear(Offset(foot.dx + half * 0.75 * light, 0), Offset(foot.dx - half * 0.85 * light, 0.01),
            [dark.fade(0), dark.fade(0.08), dark.fade(0.46)], const [0, 0.45, 1]),
    )
    ..drawRect(
      bounds,
      Paint()
        ..blendMode = BlendMode.srcATop
        ..shader = Gradient.linear(Offset(0, foot.dy - height * 0.55), Offset(0, foot.dy), [dark.fade(0), dark.fade(0.42)]),
    )
    ..restore();
}

void _paintBough(
  Canvas canvas, {
  required Offset root,
  required Offset tip,
  required double breadth,
  required double lit,
  required FirTones tones,
  required math.Random dice,
}) {
  final along = tip - root;
  var under = Offset(-along.dy, along.dx) / along.distance;
  if (under.dy < 0) under = -under;
  // [s] runs from the trunk to the tip, [v] from the upper edge (-1) to the lower one (1). A bough hangs over in an arch.
  Offset at(double s, double v) => root + along * s + under * (v * breadth * 0.5) + Offset(0, -math.sin(s * math.pi) * breadth * 0.22);
  double rough(double by) => (dice.nextDouble() - 0.5) * by;

  final twigs = breadth < 9 ? 2 : (breadth < 15 ? 3 : 4);
  final needles = Path()..moveTo(at(0, -0.4).dx, at(0, -0.4).dy);
  void to(Offset over, Offset point) => needles.quadraticBezierTo(over.dx, over.dy, point.dx, point.dy);
  to(at(0.45, -0.95), at(0.86, -0.42));
  to(at(0.98, -0.18), at(1.05, 0.22));
  for (var i = 0; i < twigs; i++) {
    final s = 0.92 - 0.8 * i / twigs;
    final gap = 0.8 / twigs;
    to(at(s, 0.24), at(s - gap * 0.28, 0.34 + rough(0.14)));
    to(at(s - gap * 0.42, 0.9), at(s - gap * 0.62 + 0.03, 1.12 + rough(0.4)));
    to(at(s - gap * 0.80, 0.7), at(s - gap, 0.36));
  }
  to(at(0, 0.5), at(0, -0.4));
  needles.close();
  canvas.drawPath(
    needles,
    Paint()..shader = Gradient.linear(at(0.5, -0.8), at(0.5, 1.1), [tones.needles.to(tones.snowShade, 0.18 * lit), tones.needlesDeep]),
  );

  // The snow lies on the upper side and hangs over the edge in soft lumps.
  final load = tones.load;
  final depth = -0.86 + 1.25 * load;
  final snow = strokeThrough([
    at(0.04, -0.55),
    at(0.30, -0.98 - 0.12 * load),
    at(0.62, -0.96 - 0.14 * load),
    at(0.90, -0.62),
    at(1.02, -0.08),
    at(0.93, depth * 0.62 + rough(0.2)),
    at(0.80, depth * 0.40 + rough(0.2)),
    at(0.66, depth * 1.05 + rough(0.3)),
    at(0.50, depth * 0.55 + rough(0.2)),
    at(0.36, depth * 1.10 + rough(0.3)),
    at(0.18, depth * 0.40),
  ], closed: true, tension: 0.62);
  final upper = tones.snowMid.to(tones.snowLit, lit);
  final lower = tones.snowShade.to(tones.snowMid, lit * 0.7);
  canvas.drawPath(
      snow, Paint()..shader = Gradient.linear(at(0.45, -1.1), at(0.55, 0.55), [upper, upper.to(lower, 0.45), lower], [0, 0.35, 1]));
}
