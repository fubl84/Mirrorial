import 'dart:math' as math;
import 'dart:ui';

import '../../brush.dart';

const _wall = Color(0xFF3B3266);
const _wallShade = Color(0xFF262350);
const _roofLit = Color(0xFF9DB0EE);
const _roofShade = Color(0xFF5264AE);
const _window = Color(0xFFFFD483);

/// A small village around a church. [ground] gives the height of the hill at x. Returns the mouth of the chimney that smokes.
Offset paintVillage(Canvas canvas, double centre, double Function(double x) ground, {double scale = 1}) {
  Offset on(double dx, [double dy = 0]) => Offset(centre + dx * scale, ground(centre + dx * scale) + dy * scale);

  // The warm air above the roofs.
  drawLight(canvas, on(2, -16), 96 * scale, const Color(0xFFFF9E50), strength: 0.38, squash: 0.6);

  _house(canvas, on(-29, -2.5), 12 * scale, 0.86, turned: true, lit: 2);
  _house(canvas, on(41, -2.5), 12 * scale, 0.84, lit: 1);
  _house(canvas, on(62, -0.5), 13 * scale, 0.92, turned: true, lit: 1);
  _church(canvas, on(4, 0.5), scale);
  final chimney = _house(canvas, on(-50, 2), 16 * scale, 1, lit: 2);
  _house(canvas, on(-76, 1.5), 13 * scale, 0.9, turned: true, lit: 1);
  _house(canvas, on(-20, 6), 15 * scale, 0.94, lit: 2);
  _house(canvas, on(34, 6), 17 * scale, 1, turned: true, lit: 3);

  // What the windows throw on the snow.
  for (final (dx, w) in const [(-50.0, 17.0), (-18.0, 17.0), (5.0, 24.0), (32.0, 20.0)]) {
    drawLight(canvas, on(dx, 9), w * scale, const Color(0xFFFFB260), strength: 0.62, squash: 0.30);
  }
  return chimney;
}

/// A house with its gable to us and the long side turned away. Returns the mouth of its chimney.
Offset _house(Canvas canvas, Offset foot, double w, double tall, {bool turned = false, required int lit}) {
  final s = turned ? -1.0 : 1.0;
  Offset p(double x, double y) => foot + Offset(x * w * s, y * w);
  Path shape(List<Offset> points) => Path()..addPolygon(points, true);
  final wallTop = -0.52 * tall;
  final ridge = -1.12 * tall;

  canvas
    ..drawPath(shape([p(0, 0), p(0, wallTop), p(0.92, wallTop - 0.04), p(0.92, -0.05)]), Paint()..color = _wallShade)
    ..drawPath(shape([p(-0.72, 0), p(-0.72, wallTop), p(-0.36, ridge), p(0, wallTop), p(0, 0)]), Paint()..color = _wall);

  // Chimney, then the roof with a thick quilt of snow over it.
  canvas.drawPath(shape([p(0.42, ridge + 0.1), p(0.42, ridge - 0.22), p(0.56, ridge - 0.22), p(0.56, ridge + 0.1)]),
      Paint()..color = const Color(0xFF6E5286));
  canvas.drawPath(
      shape([p(0.39, ridge - 0.2), p(0.39, ridge - 0.29), p(0.59, ridge - 0.29), p(0.59, ridge - 0.2)]), Paint()..color = _roofLit);
  final quilt = Path()
    ..moveTo(p(-0.38, ridge - 0.10).dx, p(-0.38, ridge - 0.10).dy)
    ..quadraticBezierTo(p(0.2, ridge - 0.16).dx, p(0.2, ridge - 0.16).dy, p(0.62, ridge - 0.08).dx, p(0.62, ridge - 0.08).dy)
    ..quadraticBezierTo(p(0.86, ridge + 0.26).dx, p(0.86, ridge + 0.26).dy, p(1.02, wallTop + 0.05).dx, p(1.02, wallTop + 0.05).dy)
    ..quadraticBezierTo(p(0.6, wallTop + 0.13).dx, p(0.6, wallTop + 0.13).dy, p(0.08, wallTop + 0.09).dx, p(0.08, wallTop + 0.09).dy)
    ..close();
  canvas.drawPath(
      quilt,
      Paint()
        ..shader = Gradient.linear(
            p(0.2, ridge - 0.1), p(0.4, wallTop + 0.1), turned ? const [_roofShade, _roofShade] : const [_roofLit, _roofShade]));
  final eave = Path()
    ..moveTo(p(-0.84, wallTop + 0.08).dx, p(-0.84, wallTop + 0.08).dy)
    ..lineTo(p(-0.37, ridge - 0.12).dx, p(-0.37, ridge - 0.12).dy)
    ..lineTo(p(0.11, wallTop + 0.08).dx, p(0.11, wallTop + 0.08).dy);
  canvas.drawPath(
    eave,
    Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = w * 0.13
      ..strokeJoin = StrokeJoin.round
      ..strokeCap = StrokeCap.round
      ..color = turned ? _roofLit.to(_roofShade, 0.15) : _roofLit.to(_roofShade, 0.35),
  );

  final panes = [
    Rect.fromLTWH(-0.49, -0.44 * tall, 0.26, 0.27),
    Rect.fromLTWH(0.17, -0.40 * tall, 0.20, 0.22),
    Rect.fromLTWH(0.56, -0.40 * tall, 0.20, 0.22)
  ];
  for (final pane in panes.take(lit)) {
    final a = p(pane.left, pane.top), b = p(pane.right, pane.bottom);
    final r = Rect.fromLTRB(math.min(a.dx, b.dx), a.dy, math.max(a.dx, b.dx), b.dy);
    drawLight(canvas, r.center, w * 0.62, const Color(0xFFFFA550), strength: 0.7);
    canvas.drawRect(r, Paint()..color = _window);
  }
  return p(0.49, ridge - 0.3);
}

void _church(Canvas canvas, Offset foot, double scale) {
  Offset p(double x, double y) => foot + Offset(x, y) * scale;
  Path shape(List<Offset> points) => Path()..addPolygon(points, true);
  Paint colour(Color c) => Paint()..color = c;

  // The nave runs to the right of the tower.
  canvas
    ..drawPath(shape([p(4, 0), p(4, -13), p(29, -13), p(29, -0.5)]), colour(_wallShade.to(_wall, 0.45)))
    ..drawPath(
      strokeThrough([p(4, -24.5), p(15, -25), p(26, -24.2), p(29, -18), p(31.4, -12), p(18, -11.2), p(3.4, -11.6)],
          closed: true, tension: 0.18),
      Paint()..shader = Gradient.linear(p(10, -25), p(14, -11), const [_roofLit, _roofShade]),
    );
  for (final x in const [9.5, 16.0, 22.5]) {
    _arch(canvas, p(x, -2.6), 3.2 * scale, 7 * scale);
  }

  // The tower with its needle of a spire.
  canvas
    ..drawPath(shape([p(-6.4, 0.6), p(-6.4, -29), p(5, -29), p(5, 0.6)]),
        Paint()..shader = Gradient.linear(p(-6.4, 0), p(5, 0), [_wallShade, _wall.to(_roofShade, 0.2)]))
    ..drawPath(
      Path()
        ..moveTo(p(-8.2, -28).dx, p(-8.2, -28).dy)
        ..quadraticBezierTo(p(-2.6, -33).dx, p(-2.6, -33).dy, p(-0.7, -54).dx, p(-0.7, -54).dy)
        ..quadraticBezierTo(p(1.2, -33).dx, p(1.2, -33).dy, p(6.8, -28).dx, p(6.8, -28).dy)
        ..quadraticBezierTo(p(-0.7, -26).dx, p(-0.7, -26).dy, p(-8.2, -28).dx, p(-8.2, -28).dy)
        ..close(),
      Paint()..shader = Gradient.linear(p(-7, 0), p(6, 0), const [_roofShade, _roofShade, _roofLit, _roofLit], const [0, 0.42, 0.56, 1]),
    )
    ..drawLine(
        p(-0.7, -52),
        p(-0.7, -60),
        Paint()
          ..color = const Color(0xFFE8C98A)
          ..strokeWidth = 0.9 * scale)
    ..drawLine(
        p(-2.7, -57.4),
        p(1.3, -57.4),
        Paint()
          ..color = const Color(0xFFE8C98A)
          ..strokeWidth = 0.9 * scale);
  _arch(canvas, p(-0.7, -19), 3.6 * scale, 6.4 * scale);
  _arch(canvas, p(-0.7, -0.2), 4 * scale, 7.4 * scale);
}

void _arch(Canvas canvas, Offset foot, double w, double h) {
  drawLight(canvas, foot - Offset(0, h / 2), h * 0.95, const Color(0xFFFFA550), strength: 0.62);
  canvas.drawRRect(
    RRect.fromRectAndCorners(Rect.fromLTRB(foot.dx - w / 2, foot.dy - h, foot.dx + w / 2, foot.dy),
        topLeft: Radius.circular(w / 2), topRight: Radius.circular(w / 2)),
    Paint()..color = _window,
  );
}
