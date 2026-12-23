import 'dart:math' as math;
import 'dart:ui';

import '../../brush.dart';
import 'night.dart';
import 'fir.dart';
import 'snowman.dart' show paintBauble;

/// A lamp on the tree. [phase] keeps the lamps from twinkling in step.
typedef TreeLight = ({Offset at, double phase, double speed, int rgb});

const _spread = 0.355;

/// The one decorated tree, lit from within or still dark. Returns its lamps, which the scene lets twinkle.
List<TreeLight> paintDecoratedTree(Canvas canvas, Offset foot, double height, {bool isLit = true}) {
  final dice = math.Random(24);
  final middle = foot - Offset(0, height * 0.42);
  final bounds = Rect.fromLTRB(foot.dx - height * 0.55, foot.dy - height * 1.12, foot.dx + height * 0.55, foot.dy + 4);

  // First the light in the air behind it.
  if (isLit) drawLight(canvas, middle, height * 0.86, const Color(0xFFFFA64D), strength: 0.40, squash: 1.05);

  canvas.saveLayer(bounds, Paint());
  paintFir(canvas, foot: foot, height: height, seed: 61, tones: FirTones.decorated, light: -0.6, spread: _spread);
  // The lamps warm the boughs from inside, the edges stay cool.
  if (isLit) {
    canvas.drawRect(
      bounds,
      Paint()
        ..blendMode = BlendMode.srcATop
        ..shader = lightPool(foot - Offset(0, height * 0.36), height * 0.52, const Color(0xFFFFC766), strength: 0.26, squash: 1.35),
    );
  }
  canvas
    ..drawRect(
      bounds,
      Paint()
        ..blendMode = BlendMode.srcATop
        ..shader =
            Gradient.linear(foot - Offset(0, height * 0.2), foot, [const Color(0xFF0B1238).fade(0), const Color(0xFF0B1238).fade(0.40)]),
    )
    ..restore();

  final lights = <TreeLight>[];
  final baubles = <(Offset, double, Color)>[];
  const colours = [Color(0xFFD02C3C), Color(0xFFE9B04A), Color(0xFFB58EC7), Color(0xFFD02C3C), Color(0xFFE6E2F4)];
  const rows = 6;
  for (var row = 0; row < rows; row++) {
    final t = 0.02 + 0.80 * row / (rows - 1);
    final y = foot.dy - height * (0.15 + 0.78 * t);
    final half = firHalfWidth(height, _spread, t) * 0.86;
    final sag = height * 0.045 * (1 - t * 0.6);
    final tilt = (row.isEven ? 1 : -1) * height * 0.012;
    Offset on(double k) => Offset(foot.dx + half * k, y + sag * (1 - k * k) + tilt * k);
    canvas.drawPath(
      strokeThrough([for (var i = 0; i <= 8; i++) on(-1 + i / 4)]),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.1
        ..color = const Color(0xFFF2BE62).fade(0.42),
    );
    final count = math.max(2, (half * 2 / 13.5).round());
    for (var i = 0; i < count; i++) {
      final k = count == 1 ? 0.0 : -0.95 + 1.9 * i / (count - 1);
      final at = on(k + (dice.nextDouble() - 0.5) * 0.05) + Offset(0, 1.6 + dice.nextDouble());
      final roll = dice.nextDouble();
      lights.add((
        at: at,
        phase: dice.nextDouble() * 2 * math.pi,
        speed: 0.6 + dice.nextDouble() * 0.9,
        rgb: roll < 0.70 ? 0xFFD591 : (roll < 0.86 ? 0xFF7A5C : 0xFFF0CE),
      ));
    }
    final hung = math.max(1, count - 3);
    for (var i = 0; i < hung && row < rows - 1; i++) {
      final k = hung == 1 ? 0.15 : -0.78 + 1.56 * (i + 0.5 * (row % 2)) / hung + 0.12;
      baubles
          .add((on(k) + Offset(0, height * 0.066), height * (0.021 + dice.nextDouble() * 0.006), colours[(row * 2 + i) % colours.length]));
    }
  }
  for (final (at, r, colour) in baubles) {
    paintBauble(canvas, at, r, colour);
  }
  for (final l in lights) {
    if (!isLit) {
      // A lamp of glass, with the moon in it.
      canvas
        ..drawCircle(l.at, 1.9, Paint()..color = Color(0xFF000000 | l.rgb).to(const Color(0xFF2A2036), 0.45))
        ..drawCircle(l.at - const Offset(0.6, 0.7), 0.6, Paint()..color = Night.moon.fade(0.8));
      continue;
    }
    drawLight(canvas, l.at, 9.5, Color(0xFF000000 | l.rgb), strength: 0.55);
    canvas.drawCircle(l.at, 1.5, Paint()..color = const Color(0xFFFFE9BE).to(Color(0xFF000000 | l.rgb), 0.35));
  }
  return lights;
}

/// Where the star sits on a tree of this place and height.
Offset starOn(Offset foot, double height) => foot - Offset(-height * 0.004, height * 1.02);

void paintStar(Canvas canvas, Offset centre, double r, {bool isLit = true}) {
  if (isLit) drawLight(canvas, centre, r * 5.2, const Color(0xFFFFC865), strength: 0.62);
  Offset corner(int i, double radius) => centre + Offset(math.sin(i * math.pi / 5 + 0.06), -math.cos(i * math.pi / 5 + 0.06)) * radius;
  final outline = Path();
  for (var i = 0; i < 10; i++) {
    final p = corner(i, i.isEven ? r : r * 0.47);
    i == 0 ? outline.moveTo(p.dx, p.dy) : outline.lineTo(p.dx, p.dy);
  }
  outline.close();
  canvas
    ..drawPath(
      outline,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = r * 0.24
        ..strokeJoin = StrokeJoin.round
        ..color = const Color(0xFFE79A2E),
    )
    ..drawPath(outline, Paint()..color = const Color(0xFFFFCB57));
  for (var i = 0; i < 10; i += 2) {
    final facet = Path()
      ..moveTo(centre.dx, centre.dy)
      ..lineTo(corner(i, r).dx, corner(i, r).dy)
      ..lineTo(corner(i + 1, r * 0.47).dx, corner(i + 1, r * 0.47).dy)
      ..close();
    canvas.drawPath(facet, Paint()..color = const Color(0xFFFFF1C4).fade(0.85));
  }
}
