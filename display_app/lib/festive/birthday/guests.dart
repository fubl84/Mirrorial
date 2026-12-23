import 'dart:math' as math;
import 'dart:ui';

import '../brush.dart';
import '../sprites.dart';

/// The movable parts of those who bring presents. All of them look to the right, where the light is, and stand at 0, 0.
enum Part {
  mouseTail,
  mouseLeg,
  mouseFarLeg,
  mouse,
  mouseArm,
  mouseFarArm,
  robin,
  robinWing,
  robinFarWing,
  balloonRuby,
  balloonHoney,
  balloonPetrol,
  glint;

  Sprite get sprite => switch (this) {
        mouseTail => const Sprite(Rect.fromLTRB(-30, -28, -2, 2), _mouseTail, pivot: Offset(-6, -8)),
        mouseLeg => Sprite(const Rect.fromLTRB(-8, -14, 11, 2), (canvas) => _mouseLeg(canvas, 1), pivot: const Offset(0, -9)),
        mouseFarLeg => Sprite(const Rect.fromLTRB(-8, -14, 11, 2), (canvas) => _mouseLeg(canvas, 0.55), pivot: const Offset(0, -9)),
        mouse => const Sprite(Rect.fromLTRB(-15, -62, 22, -3), _mouse),
        mouseArm => Sprite(const Rect.fromLTRB(-5, -27, 17, -12), (canvas) => _mouseArm(canvas, 1), pivot: const Offset(0, -21)),
        mouseFarArm => Sprite(const Rect.fromLTRB(-5, -27, 17, -12), (canvas) => _mouseArm(canvas, 0.55), pivot: const Offset(0, -21)),
        robin => const Sprite(Rect.fromLTRB(-23, -24, 19, 5), _robin),
        robinWing => Sprite(const Rect.fromLTRB(-23, -13, 4, 6), (canvas) => _robinWing(canvas, 1)),
        robinFarWing => Sprite(const Rect.fromLTRB(-23, -13, 4, 6), (canvas) => _robinWing(canvas, 0.5)),
        balloonRuby => Sprite(const Rect.fromLTRB(-17, -44, 17, 3), (canvas) => paintBalloon(canvas, const Color(0xFFD9264A))),
        balloonHoney => Sprite(const Rect.fromLTRB(-17, -44, 17, 3), (canvas) => paintBalloon(canvas, const Color(0xFFF0A02A))),
        balloonPetrol => Sprite(const Rect.fromLTRB(-17, -44, 17, 3), (canvas) => paintBalloon(canvas, const Color(0xFF159AA6))),
        glint => const Sprite(Rect.fromLTRB(-16, -16, 16, 16), _glint),
      };
}

const _fur = Color(0xFFA08C86), _furLit = Color(0xFFE2CDB8), _furDeep = Color(0xFF3B2F3A);
const _skin = Color(0xFFE59A92);
const _coal = Color(0xFF120E1A);

Paint _round(Offset light, double radius, List<Color> colours, [List<double>? stops]) =>
    Paint()..shader = Gradient.radial(light, radius, colours, stops ?? [for (var i = 0; i < colours.length; i++) i / (colours.length - 1)]);

void _mouseTail(Canvas canvas) {
  const way = [Offset(-6, -8), Offset(-13, -3.4), Offset(-21, -4.4), Offset(-25.6, -11), Offset(-23.6, -18), Offset(-19.4, -21)];
  final path = strokeThrough(way);
  for (final metric in path.computeMetrics()) {
    for (var at = 0.0; at < metric.length; at += 0.5) {
      final part = at / metric.length;
      canvas.drawCircle(metric.getTangentForOffset(at)!.position, mix(1.7, 0.6, part), Paint()..color = const Color(0xFF9A6A68).to(_skin, part * 0.6));
    }
  }
}

void _mouseLeg(Canvas canvas, double light) {
  Color lit(Color colour) => _furDeep.to(colour, light);
  canvas
    ..drawOval(const Rect.fromLTRB(-5.4, -13, 4.6, -2.6), _round(const Offset(2, -10), 9, [lit(_fur.to(_furLit, 0.3)), lit(_fur), _furDeep]))
    ..drawPath(
      strokeThrough(const [Offset(-4.4, -1.2), Offset(-2.4, -4.4), Offset(3, -4.2), Offset(8.4, -2.6), Offset(9.6, -0.8), Offset(4, 0)], closed: true),
      _round(const Offset(6, -4), 11, [lit(const Color(0xFFF4B8AC)), lit(_skin), lit(const Color(0xFF8A4F55))]),
    );
}

void _mouseArm(Canvas canvas, double light) {
  Color lit(Color colour) => _furDeep.to(colour, light);
  final arm = strokeThrough(const [Offset(-2.6, -21.4), Offset(0.6, -24), Offset(7, -21.6), Offset(12.6, -19.4), Offset(12, -16.2), Offset(5, -17), Offset(-0.8, -18)], closed: true);
  canvas
    ..drawPath(arm, Paint()..shader = Gradient.linear(const Offset(4, -24), const Offset(3, -15), [lit(_furLit), lit(_fur), lit(const Color(0xFF6A5963))], const [0, 0.45, 1]))
    ..drawCircle(const Offset(13.2, -17.6), 2.1, Paint()..color = lit(_skin));
}

void _mouse(Canvas canvas) {
  void ear(Offset at, double r, double light) {
    canvas
      ..drawCircle(at, r, _round(at + Offset(r * 0.4, -r * 0.4), r * 1.7, [_furDeep.to(_furLit, light), _furDeep.to(_fur, light), _furDeep]))
      ..drawOval(Rect.fromCenter(center: at + Offset(r * 0.14, r * 0.1), width: r * 1.24, height: r * 1.36),
          _round(at + Offset(r * 0.3, -r * 0.2), r * 1.1, [_furDeep.to(const Color(0xFFF4AFA6), light), _furDeep.to(const Color(0xFFB56A70), light)]));
  }

  ear(const Offset(8.4, -39.4), 5.2, 0.62);
  // The body: a pear with a light belly.
  final body = strokeThrough(const [Offset(-1.6, -27), Offset(5.6, -24), Offset(8.8, -15), Offset(6.4, -6.4), Offset(-1.4, -4.4), Offset(-9, -7), Offset(-10.4, -14), Offset(-6.6, -22.4)], closed: true);
  canvas
    ..drawPath(body, _round(const Offset(5, -20), 19, const [_furLit, _fur, Color(0xFF6A5963), _furDeep], const [0, 0.34, 0.7, 1]))
    ..save()
    ..clipPath(body)
    ..drawOval(const Rect.fromLTRB(-1, -23, 13, -4), _round(const Offset(7, -16), 11, [const Color(0xFFFFF0DA), const Color(0xFFE6CDB4).fade(0.8), const Color(0x00E6CDB4)]))
    ..restore();
  // The head with its pointed nose.
  final head = Path()
    ..moveTo(-6.8, -32)
    ..cubicTo(-6.8, -37.6, -2.2, -40.4, 3.4, -39.8)
    ..cubicTo(9.2, -39.2, 12.6, -33.4, 17.2, -31.2)
    ..cubicTo(18.8, -30.2, 18.2, -28.2, 16.2, -27.6)
    ..cubicTo(12.4, -25.2, 6, -23.6, 0.4, -24.2)
    ..cubicTo(-4.4, -24.8, -6.8, -28, -6.8, -32)
    ..close();
  canvas
    ..drawPath(head, _round(const Offset(7, -35), 19, const [Color(0xFFEBD8C3), _fur, Color(0xFF665560), _furDeep], const [0, 0.42, 0.8, 1]))
    ..save()
    ..clipPath(head)
    ..drawOval(const Rect.fromLTRB(4, -31, 20, -23), _round(const Offset(12, -28), 8, [const Color(0xFFFFF0DA).fade(0.9), const Color(0x00FFF0DA)]))
    ..drawCircle(const Offset(5.6, -28.4), 3.2, _round(const Offset(5.6, -28.4), 3.2, [const Color(0xFFFF8C8C).fade(0.55), const Color(0x00FF8C8C)]))
    ..restore();
  ear(const Offset(-3.6, -39), 6.2, 1);
  // Eye, nose, whiskers, a small smile.
  final hair = Paint()
    ..style = PaintingStyle.stroke
    ..strokeWidth = 0.5
    ..strokeCap = StrokeCap.round
    ..color = const Color(0xFFFFF0DA).fade(0.6);
  canvas
    ..drawOval(Rect.fromCenter(center: const Offset(7, -33.6), width: 3.1, height: 3.9), Paint()..color = _coal)
    ..drawCircle(const Offset(7.7, -34.6), 0.85, Paint()..color = const Color(0xFFFFFFFF))
    ..drawOval(Rect.fromCenter(center: const Offset(17.2, -29.9), width: 3.4, height: 2.8), _round(const Offset(17.8, -30.6), 2.2, const [Color(0xFFFFC4BC), Color(0xFFD4636C)]))
    ..drawLine(const Offset(13.4, -28.6), const Offset(19.4, -24.4), hair)
    ..drawLine(const Offset(13.8, -29.2), const Offset(20.4, -27), hair)
    ..drawPath(strokeThrough(const [Offset(15.2, -27), Offset(12.4, -26), Offset(9.8, -27)]), Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 0.7
      ..strokeCap = StrokeCap.round
      ..color = const Color(0xFF5A2F3C));
  // Dressed for the day: a bow tie and a hat.
  final tie = Path()
    ..moveTo(4.4, -23.4)
    ..lineTo(9.8, -26)
    ..lineTo(10.2, -20.4)
    ..close()
    ..moveTo(4.4, -23.4)
    ..lineTo(-0.6, -25.4)
    ..lineTo(-0.4, -20.4)
    ..close();
  canvas
    ..drawPath(tie, Paint()..shader = Gradient.linear(const Offset(0, -26), const Offset(8, -20), const [Color(0xFFFF9A78), Color(0xFFC93A36)]))
    ..drawCircle(const Offset(4.6, -23.2), 1.5, Paint()..color = const Color(0xFFFFB08C))
    ..save()
    ..translate(2.2, -38.6)
    ..rotate(-0.13);
  final hat = Path()
    ..moveTo(-5.4, 0.6)
    ..lineTo(0, -17)
    ..lineTo(5.4, 0.6)
    ..quadraticBezierTo(0, 2.8, -5.4, 0.6)
    ..close();
  canvas
    ..drawPath(hat, Paint()..shader = Gradient.linear(const Offset(-5, 0), const Offset(5, 0), const [Color(0xFF14264F), Color(0xFF3F6BE0), Color(0xFF7CA6FF), Color(0xFF3A62CC)], const [0, 0.5, 0.74, 1]))
    ..save()
    ..clipPath(hat);
  for (final y in const [-1.6, -7.0, -12.2]) {
    canvas.drawPath(
        strokeThrough([Offset(-6, y - 1.4), Offset(0, y + 0.8), Offset(6, y - 1.4)]),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.9
          ..shader = Gradient.linear(const Offset(-5, 0), const Offset(5, 0), const [Color(0xFF6E4A14), Color(0xFFFFD884), Color(0xFFE8A83C)], const [0, 0.7, 1]));
  }
  canvas.restore();
  for (var i = 0; i < 9; i++) {
    final angle = i * 2 * math.pi / 9;
    canvas.drawCircle(Offset(math.cos(angle) * 1.7, -17.6 + math.sin(angle) * 1.7), 1.35, Paint()..color = (i > 5 || i < 2 ? const Color(0xFFFFE9C0) : const Color(0xFFD78A4A)));
  }
  canvas
    ..drawCircle(const Offset(0.3, -18), 1.7, Paint()..color = const Color(0xFFFFF2D6))
    ..restore();
}

/// A robin in the air. It carries the ribbon in its feet.
void _robin(Canvas canvas) {
  final tail = Path()
    ..moveTo(-8, -5)
    ..lineTo(-21.6, -8.4)
    ..lineTo(-22, -5.4)
    ..lineTo(-20.6, -3)
    ..lineTo(-7, -0.6)
    ..close();
  canvas.drawPath(tail, Paint()..shader = Gradient.linear(const Offset(-21, 0), const Offset(-7, 0), const [Color(0xFF3A2C34), Color(0xFF7A6168)]));
  final feet = Paint()
    ..strokeWidth = 0.9
    ..strokeCap = StrokeCap.round
    ..color = const Color(0xFFB07A5A);
  canvas
    ..drawLine(const Offset(-1.6, -1), const Offset(-0.6, 3.6), feet)
    ..drawLine(const Offset(1.8, -1), const Offset(1.2, 3.6), feet);
  final body = Path()
    ..moveTo(-9.6, -3.4)
    ..cubicTo(-8.8, -8.6, -2.4, -11.4, 1.8, -14.2)
    ..cubicTo(3.4, -20.4, 12.4, -21.2, 13.8, -14.6)
    ..cubicTo(14.8, -8, 11, -0.6, 2, 0)
    ..cubicTo(-4, 0.4, -9, -0.8, -9.6, -3.4)
    ..close();
  canvas
    ..drawPath(body, Paint()..shader = Gradient.linear(const Offset(-2, -16), const Offset(4, 0), const [Color(0xFFC2A892), Color(0xFF7E6668), Color(0xFF4A3943)], const [0, 0.5, 1]))
    ..save()
    ..clipPath(body)
    ..drawOval(const Rect.fromLTRB(-3, -5, 10, 4), _round(const Offset(5, -2), 9, const [Color(0xFFFFF2E2), Color(0xFFD8C2B4), Color(0x00D8C2B4)]))
    ..drawPath(
        strokeThrough(const [Offset(6.4, -18.4), Offset(14, -19), Offset(16, -10), Offset(10.6, -3), Offset(4, -4.6), Offset(3.4, -11.6)], closed: true),
        _round(const Offset(12, -12), 12, const [Color(0xFFFFB067), Color(0xFFEE6A2C), Color(0xFF9E3414)]))
    ..restore();
  final beak = Path()
    ..moveTo(13.2, -16.4)
    ..lineTo(18, -14.4)
    ..lineTo(13.4, -13)
    ..close();
  canvas
    ..drawPath(beak, Paint()..shader = Gradient.linear(const Offset(14, -16), const Offset(14, -13), const [Color(0xFF9A7A60), Color(0xFF3A2A2A)]))
    ..drawOval(Rect.fromCenter(center: const Offset(9.6, -15.6), width: 2.6, height: 3), Paint()..color = _coal)
    ..drawCircle(const Offset(10.2, -16.4), 0.75, Paint()..color = const Color(0xFFFFFFFF));
}

/// Stretched out behind the shoulder at 0, 0.
void _robinWing(Canvas canvas, double light) {
  Color lit(Color colour) => const Color(0xFF1F171F).to(colour, light);
  final wing = Path()
    ..moveTo(3, -1)
    ..cubicTo(0, -8.6, -9, -12, -21.6, -11)
    ..lineTo(-19.6, -8.4)
    ..lineTo(-20.6, -6.4)
    ..lineTo(-17, -5)
    ..lineTo(-16.6, -2.6)
    ..lineTo(-12.6, -2)
    ..lineTo(-11, 0.6)
    ..cubicTo(-6, 3, 1, 3.4, 3, -1)
    ..close();
  canvas
    ..drawPath(wing, Paint()..shader = Gradient.linear(const Offset(-6, -11), const Offset(-4, 3), [lit(const Color(0xFFC9AE96)), lit(const Color(0xFF86696A)), lit(const Color(0xFF4F3B46))], const [0, 0.5, 1]))
    ..save()
    ..clipPath(wing);
  final feather = Paint()
    ..style = PaintingStyle.stroke
    ..strokeWidth = 0.7
    ..color = const Color(0x70140C14);
  for (final (from, to) in const [(Offset(-2, -4), Offset(-20, -8.6)), (Offset(-1, -2.4), Offset(-17, -4.8)), (Offset(0, -1), Offset(-13, -1.8))]) {
    canvas.drawPath(strokeThrough([from, Offset.lerp(from, to, 0.5)! + const Offset(0, -0.8), to]), feather);
  }
  canvas.restore();
}

/// Its knot is at 0, 0.
void paintBalloon(Canvas canvas, Color colour) {
  Color lit(double level) => level > 1 ? colour.to(const Color(0xFFFFF4E0), level - 1) : Color.lerp(const Color(0xFF08040C), colour, level)!;
  final skin = Path()
    ..moveTo(0, -2)
    ..cubicTo(-5, -5.4, -16, -14, -16, -26.4)
    ..cubicTo(-16, -36.4, -9, -43, 0, -43)
    ..cubicTo(9, -43, 16, -36.4, 16, -26.4)
    ..cubicTo(16, -14, 5, -5.4, 0, -2)
    ..close();
  canvas
    ..drawPath(Path()..addPolygon(const [Offset(0, -2.6), Offset(-2.6, 1.4), Offset(2.6, 1.4)], true), Paint()..color = lit(0.7))
    ..drawPath(skin, _round(const Offset(6, -31), 27, [lit(1.32), lit(1), lit(0.68), lit(0.34)], const [0, 0.34, 0.72, 1]))
    ..save()
    ..clipPath(skin)
    // The light goes through the thin skin on the far side.
    ..drawPath(skin, _round(const Offset(-10, -15), 12, [lit(1.1).fade(0.55), lit(1).fade(0)]))
    ..restore()
    ..drawPath(
        strokeThrough(const [Offset(6.4, -38.4), Offset(10.6, -34.4), Offset(11.6, -29)]),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.6
          ..strokeCap = StrokeCap.round
          ..color = const Color(0xFFFFFFFF).fade(0.72))
    ..drawCircle(const Offset(11.4, -24.6), 1.2, Paint()..color = const Color(0xFFFFFFFF).fade(0.5));
}

/// A point of light on satin or gold.
void _glint(Canvas canvas) {
  drawLight(canvas, Offset.zero, 12, const Color(0xFFFFC46A), strength: 0.75, blend: BlendMode.srcOver);
  final rays = Path();
  for (var i = 0; i < 4; i++) {
    final to = i * math.pi / 2, reach = i.isEven ? 11.0 : 15.0, between = to + math.pi / 4;
    if (i == 0) rays.moveTo(reach, 0);
    final next = to + math.pi / 2, nextReach = i.isEven ? 15.0 : 11.0;
    rays.quadraticBezierTo(math.cos(between) * 1.1, math.sin(between) * 1.1, math.cos(next) * nextReach, math.sin(next) * nextReach);
  }
  canvas.drawPath(rays..close(), Paint()..shader = Gradient.radial(Offset.zero, 15, [const Color(0xFFFFFDF4), const Color(0xFFFFE7B0).fade(0.8), const Color(0x00FFD27A)], const [0, 0.3, 1]));
}
