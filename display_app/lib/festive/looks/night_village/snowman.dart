import 'dart:math' as math;
import 'dart:ui';

import '../../brush.dart';
import 'night.dart';

const _coal = Color(0xFF14122A);
const _twig = Color(0xFF3B2A33);
const _twigLit = Color(0xFFB98A6A);
const _wool = Color(0xFFB3242F);
const _woolDeep = Color(0xFF66101F);
const _woolWarm = Color(0xFFF0624A);
const _cream = Color(0xFFEAD9C8);

/// The snowman helps with the tree: he looks up at it and holds the next bauble. A robin sits on his other hand.
/// The moon lights him from the upper left, the tree from the right. He is about 142 units high.
void paintSnowman(Canvas canvas, Offset foot, {double scale = 1, bool isTreeLit = true}) {
  final dice = math.Random(7);
  canvas
    ..save()
    ..translate(foot.dx, foot.dy)
    ..scale(scale);

  _arm(canvas, const [
    Offset(-20, -72),
    Offset(-34, -80),
    Offset(-49, -96)
  ], const [
    [Offset(-49, -96), Offset(-55, -107)],
    [Offset(-46, -92), Offset(-59, -96)],
    [Offset(-41, -86), Offset(-41, -99)],
  ]);
  _scarfInTheWind(canvas);

  _ball(canvas, const Offset(0, -27), 35, 30, dice, isTreeLit);
  _ball(canvas, const Offset(2, -69), 26, 23, dice, isTreeLit);
  _coalButtons(canvas);
  _ball(canvas, const Offset(5, -103), 19, 17.5, dice, isTreeLit);
  _face(canvas);
  _scarf(canvas);
  _hat(canvas, dice);

  _arm(canvas, const [
    Offset(24, -72),
    Offset(38, -78),
    Offset(55, -93)
  ], const [
    [Offset(55, -93), Offset(64, -96)],
    [Offset(51, -89.5), Offset(53, -103)],
    [Offset(46, -85), Offset(58, -84)],
  ]);
  _bauble(canvas, const Offset(62, -96));
  _robin(canvas, const Offset(-41, -99));
  _snowAtTheFoot(canvas, isTreeLit);
  canvas.restore();
}

void _ball(Canvas canvas, Offset c, double rx, double ry, math.Random dice, bool isTreeLit) {
  final shape = blob(c, rx, ry, dice, wobble: 0.018, points: 14);
  canvas
    ..save()
    ..clipPath(shape)
    ..drawPath(
      shape,
      Paint()
        ..shader = Gradient.radial(
          c + Offset(-rx * 0.42, -ry * 0.55),
          rx * 1.75,
          const [Color(0xFFDCE5FF), Color(0xFFAFC0F3), Color(0xFF7488CF), Color(0xFF44539F), Color(0xFF333F86)],
          const [0, 0.26, 0.58, 0.86, 1],
        ),
    );
  // Rolled snow: faint bands that follow the ball.
  for (var i = 0; i < 5; i++) {
    final y = c.dy - ry * 0.7 + i * ry * 0.36;
    final half = rx * math.sqrt(math.max(0, 1 - math.pow((y - c.dy) / ry, 2)));
    canvas.drawPath(
      strokeThrough([Offset(c.dx - half * 0.8, y), Offset(c.dx - half * 0.1, y + ry * 0.12), Offset(c.dx + half * 0.7, y - ry * 0.02)]),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.6
        ..strokeCap = StrokeCap.round
        ..color = (i.isEven ? const Color(0xFFFFFFFF) : const Color(0xFF2A3678)).fade(0.07),
    );
  }
  if (isTreeLit) {
    final right = c + Offset(rx * 1.05, -ry * 0.02);
    drawLight(canvas, right, rx * 1.3, const Color(0xFFFFB45C), strength: 0.95, blend: BlendMode.srcOver);
    drawLight(canvas, c + Offset(rx * 1.02, -ry * 0.05), rx * 0.85, const Color(0xFFFFE3B0), strength: 0.75, blend: BlendMode.srcOver);
  }
  canvas
    ..drawPath(
      shape,
      Paint()
        ..shader = Gradient.linear(
            c + Offset(0, ry * 0.25), c + Offset(0, ry), [const Color(0xFF1B2560).fade(0), const Color(0xFF1B2560).fade(0.6)]),
    )
    ..restore();
}

void _coalButtons(Canvas canvas) {
  for (final (at, r) in const [(Offset(9, -77), 2.5), (Offset(11, -66), 2.7), (Offset(11.5, -45), 2.9), (Offset(12, -32), 2.9)]) {
    canvas
      ..drawOval(Rect.fromCenter(center: at, width: r * 2, height: r * 1.9), Paint()..color = _coal)
      ..drawCircle(at + Offset(r * 0.35, -r * 0.3), r * 0.28, Paint()..color = const Color(0xFFFFD9A0).fade(0.75));
  }
}

void _face(Canvas canvas) {
  void eye(Offset at, double r) {
    canvas
      ..drawOval(Rect.fromCenter(center: at, width: r * 1.8, height: r * 2.25), Paint()..color = _coal)
      ..drawCircle(at + Offset(r * 0.36, -r * 0.5), r * 0.36, Paint()..color = const Color(0xFFFFEBC8));
  }

  eye(const Offset(3.6, -107), 2.7);
  eye(const Offset(15.4, -108), 2.4);
  // Twig brows, raised in wonder.
  final brow = Paint()
    ..style = PaintingStyle.stroke
    ..strokeWidth = 1.3
    ..strokeCap = StrokeCap.round
    ..color = _twig;
  canvas
    ..drawPath(strokeThrough(const [Offset(-0.6, -111.6), Offset(2.6, -113.6), Offset(6, -112.8)]), brow)
    ..drawPath(strokeThrough(const [Offset(13.2, -113.6), Offset(16, -114.2), Offset(18.6, -112.6)]), brow);
  // A glow on the cheek.
  drawLight(canvas, const Offset(1.5, -99.5), 6, const Color(0xFFFF7A7A), strength: 0.42, squash: 0.75, blend: BlendMode.srcOver);
  drawLight(canvas, const Offset(18, -100.5), 4.6, const Color(0xFFFF7A5A), strength: 0.5, squash: 0.8, blend: BlendMode.srcOver);
  // The smile, small bits of coal, higher on the side of the tree.
  for (final (at, r) in const [
    (Offset(1.2, -97.2), 1.0),
    (Offset(4.2, -94.6), 1.15),
    (Offset(8, -93.5), 1.25),
    (Offset(11.8, -94.2), 1.15),
    (Offset(15, -96.6), 1.0),
  ]) {
    canvas.drawCircle(at, r, Paint()..color = _coal);
  }
  // The carrot, a little crooked, with its shadow on the snow.
  canvas.drawPath(
    strokeThrough(const [Offset(8, -101.4), Offset(17, -99.4), Offset(26, -98)]),
    Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.4
      ..strokeCap = StrokeCap.round
      ..color = const Color(0xFF2A3678).fade(0.25),
  );
  final carrot = Path()
    ..moveTo(8.4, -106)
    ..cubicTo(14, -107.4, 22, -106.2, 32, -103.4)
    ..cubicTo(24, -101.6, 15, -100.4, 9, -101.2)
    ..cubicTo(7, -102.6, 7, -104.8, 8.4, -106)
    ..close();
  canvas.drawPath(
    carrot,
    Paint()
      ..shader = Gradient.linear(const Offset(16, -107), const Offset(16, -101),
          const [Color(0xFFFFB04A), Color(0xFFF47B24), Color(0xFFA8401A)], const [0, 0.5, 1]),
  );
  final ring = Paint()
    ..style = PaintingStyle.stroke
    ..strokeWidth = 0.6
    ..color = const Color(0xFF8A3412).fade(0.7);
  canvas
    ..drawLine(const Offset(13, -106.2), const Offset(13.6, -103.6), ring)
    ..drawLine(const Offset(18, -102), const Offset(18.4, -104), ring)
    ..drawLine(const Offset(22.6, -105.2), const Offset(23, -103.4), ring);
}

void _knit(Canvas canvas, Path shape, Offset from, Offset to) => canvas.drawPath(
      shape,
      Paint()..shader = Gradient.linear(from, to, const [_woolDeep, _wool, _woolWarm], const [0, 0.5, 1]),
    );

void _stripes(Canvas canvas, Path shape, List<(Offset, Offset)> lines, double width) {
  canvas
    ..save()
    ..clipPath(shape);
  for (final (a, b) in lines) {
    canvas.drawLine(
      a,
      b,
      Paint()
        ..strokeWidth = width
        ..color = _cream.fade(0.85),
    );
  }
  canvas.restore();
}

void _fringe(Canvas canvas, List<(Offset, Offset)> threads) {
  for (final (a, b) in threads) {
    canvas.drawLine(
      a,
      b,
      Paint()
        ..strokeWidth = 1.5
        ..strokeCap = StrokeCap.round
        ..color = _wool.to(_woolDeep, 0.25),
    );
  }
}

void _scarfInTheWind(Canvas canvas) {
  _fringe(canvas, const [
    (Offset(-46, -76), Offset(-51, -77.5)),
    (Offset(-46, -73), Offset(-51.5, -73)),
    (Offset(-45, -70), Offset(-50.5, -68.6)),
    (Offset(-44, -67.5), Offset(-49, -64.6)),
  ]);
  final tail = Path()
    ..moveTo(-10, -92)
    ..cubicTo(-22, -92, -26, -76, -36, -80)
    ..cubicTo(-40, -81, -43, -79, -46, -77)
    ..lineTo(-44, -66)
    ..cubicTo(-38, -70, -34, -70, -30, -69)
    ..cubicTo(-20, -67, -16, -80, -8, -82)
    ..close();
  _knit(canvas, tail, const Offset(-48, -70), const Offset(4, -86));
  _stripes(
      canvas,
      tail,
      const [
        (Offset(-41, -84), Offset(-38, -64)),
        (Offset(-33, -84), Offset(-31, -64)),
        (Offset(-25, -88), Offset(-19, -66)),
      ],
      2.1);
}

void _scarf(Canvas canvas) {
  // The end that hangs down in front.
  _fringe(canvas,
      [for (var i = 0; i < 5; i++) (Offset(-11 + i * 2.3, -57.5 + i * 0.3), Offset(-12.4 + i * 2.5, -52.5 + (i.isEven ? 0.8 : 0)))]);
  final end = Path()
    ..moveTo(-9, -87)
    ..cubicTo(-10, -78, -14, -68, -12.6, -57)
    ..cubicTo(-9, -55.6, -4, -55.6, -0.6, -56.4)
    ..cubicTo(-2, -66, 3, -76, 3.4, -84)
    ..close();
  _knit(canvas, end, const Offset(-16, -66), const Offset(10, -72));
  _stripes(
      canvas,
      end,
      const [
        (Offset(-16, -61.5), Offset(4, -60.5)),
        (Offset(-16, -67), Offset(4, -65)),
        (Offset(-14, -77), Offset(6, -74)),
      ],
      2.1);

  final band = Path()
    ..moveTo(-15.5, -95)
    ..cubicTo(-8, -86.5, 14, -85.5, 23.5, -94.5)
    ..cubicTo(26.5, -91.5, 26.5, -87, 24.4, -84.6)
    ..cubicTo(14, -76.6, -8, -77.6, -17.6, -85)
    ..cubicTo(-19.4, -88, -18.6, -92.4, -15.5, -95)
    ..close();
  canvas.drawPath(band.shift(const Offset(0, 2.6)), Paint()..color = const Color(0xFF1B2560).fade(0.4));
  _knit(canvas, band, const Offset(-20, -88), const Offset(27, -90));
  _stripes(
      canvas,
      band,
      const [
        (Offset(-9, -95), Offset(-12, -78)),
        (Offset(1, -92), Offset(0, -76)),
        (Offset(11, -92), Offset(12.6, -76)),
        (Offset(19, -96), Offset(22, -80)),
      ],
      2.3);
  // Knit: a soft light edge along the upper side.
  canvas.drawPath(
    strokeThrough(const [Offset(-14, -92.4), Offset(-3, -86.8), Offset(12, -87), Offset(22.6, -92)]),
    Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.1
      ..strokeCap = StrokeCap.round
      ..color = const Color(0xFFFFC0A0).fade(0.45),
  );
}

void _hat(Canvas canvas, math.Random dice) {
  canvas
    ..save()
    ..translate(3.5, -116.5)
    ..rotate(-0.19);
  const felt = [Color(0xFF4B4378), Color(0xFF2A2350), Color(0xFF1B1538), Color(0xFF6A4650)];
  final crown = Path()
    ..moveTo(-13, 0)
    ..cubicTo(-12.4, -9, -14.6, -16, -15, -23)
    ..cubicTo(-9, -26.6, 9, -27, 15.4, -22.6)
    ..cubicTo(14.4, -16, 12.8, -8, 13.4, 0)
    ..close();
  canvas.drawPath(crown, Paint()..shader = Gradient.linear(const Offset(-15, 0), const Offset(15, 0), felt, const [0, 0.35, 0.72, 1]));
  // The band and a sprig of holly.
  final band = Path()
    ..moveTo(-13, -1)
    ..quadraticBezierTo(0, 3, 13.4, -1)
    ..lineTo(13, -7)
    ..quadraticBezierTo(0, -3, -12.8, -7)
    ..close();
  canvas.drawPath(band,
      Paint()..shader = Gradient.linear(const Offset(-13, 0), const Offset(13, 0), const [_woolDeep, _wool, _woolWarm], const [0, 0.5, 1]));
  // The brim, a little bent.
  final brim = Path()
    ..moveTo(-23, -1.5)
    ..cubicTo(-16, 5.4, 15, 5.8, 23, -1)
    ..cubicTo(22, -4, 17, -3.4, 13.4, -1.6)
    ..cubicTo(6, 1.4, -6, 1.4, -13, -1.8)
    ..cubicTo(-17, -3.8, -22, -4.4, -23, -1.5)
    ..close();
  canvas
    ..drawPath(brim, Paint()..shader = Gradient.linear(const Offset(-23, 0), const Offset(23, 0), felt, const [0, 0.35, 0.72, 1]))
    ..drawPath(
      strokeThrough(const [Offset(-22, -2.4), Offset(-13, 0.6), Offset(0, 2.6)]),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 0.9
        ..strokeCap = StrokeCap.round
        ..color = Night.moonlight.fade(0.7),
    );
  // Fresh snow on the hat and on the brim.
  final cap = strokeThrough(const [
    Offset(-15.6, -22.4),
    Offset(-12, -27.4),
    Offset(-3, -30),
    Offset(8, -29.4),
    Offset(15, -26),
    Offset(16, -22),
    Offset(11.4, -21.2),
    Offset(7, -23),
    Offset(1.6, -20.6),
    Offset(-4, -23.2),
    Offset(-9.6, -20.4),
  ], closed: true);
  canvas.drawPath(
      cap,
      Paint()
        ..shader = Gradient.linear(const Offset(-12, -30), const Offset(12, -20),
            const [Color(0xFFDDE6FF), Color(0xFF90A3E0), Color(0xFFE8C9A8)], const [0, 0.6, 1]));
  canvas.drawPath(
    strokeThrough(const [Offset(-22, -2.6), Offset(-18.6, -5.4), Offset(-14, -4.6), Offset(-12.6, -1.4), Offset(-17, -1)], closed: true),
    Paint()..color = const Color(0xFFC6D3FB),
  );
  _holly(canvas, const Offset(7, -4.4));
  canvas.restore();
}

void _holly(Canvas canvas, Offset at) {
  for (final (turn, shade) in const [(-2.5, Color(0xFF2F7B4C)), (-0.7, Color(0xFF4BA464))]) {
    canvas
      ..save()
      ..translate(at.dx, at.dy)
      ..rotate(turn);
    final leaf = Path()
      ..moveTo(0, 0)
      ..quadraticBezierTo(2, -3.4, 4, -2.2)
      ..quadraticBezierTo(5.4, -4.2, 7, -2)
      ..quadraticBezierTo(8.6, -2.6, 11, 0)
      ..quadraticBezierTo(8.6, 2.6, 7, 2)
      ..quadraticBezierTo(5.4, 4, 4, 2.2)
      ..quadraticBezierTo(2, 3.4, 0, 0)
      ..close();
    canvas
      ..drawPath(leaf, Paint()..color = shade)
      ..drawLine(
          const Offset(0.6, 0),
          const Offset(9.4, 0),
          Paint()
            ..color = const Color(0xFF143D2A)
            ..strokeWidth = 0.6)
      ..restore();
  }
  for (final o in const [Offset(-1.6, 0.6), Offset(1.5, 1.1), Offset(0.2, -1.8)]) {
    canvas
      ..drawCircle(at + o, 1.75, Paint()..color = const Color(0xFFDC3038))
      ..drawCircle(at + o + const Offset(0.5, -0.6), 0.5, Paint()..color = const Color(0xFFFFD0B0));
  }
}

void _arm(Canvas canvas, List<Offset> bone, List<List<Offset>> fingers) {
  Paint pen(double width, Color colour) => Paint()
    ..style = PaintingStyle.stroke
    ..strokeWidth = width
    ..strokeCap = StrokeCap.round
    ..strokeJoin = StrokeJoin.round
    ..color = colour;
  canvas.drawPath(strokeThrough(bone), pen(3.1, _twig));
  for (final f in fingers) {
    canvas.drawPath(strokeThrough(f), pen(1.8, _twig));
  }
  canvas.drawPath(strokeThrough([for (final p in bone) p + const Offset(0.2, -0.9)]), pen(0.8, _twigLit.fade(0.8)));
}

/// The next bauble for the tree. It hangs from his finger.
void _bauble(Canvas canvas, Offset at) {
  final centre = at + const Offset(0, 14);
  canvas.drawLine(
      at,
      centre + const Offset(0, -6),
      Paint()
        ..color = const Color(0xFFE8C27A)
        ..strokeWidth = 0.8);
  paintBauble(canvas, centre, 6.2, const Color(0xFFC9283A));
}

/// A glass bauble with the light of the room in it.
void paintBauble(Canvas canvas, Offset centre, double r, Color colour) {
  canvas
    ..drawRect(
        Rect.fromCenter(center: centre + Offset(0, -r * 1.05), width: r * 0.55, height: r * 0.4), Paint()..color = const Color(0xFFE9C26E))
    ..drawCircle(
      centre,
      r,
      Paint()
        ..shader = Gradient.radial(
          centre + Offset(-r * 0.3, -r * 0.35),
          r * 1.4,
          [colour.to(const Color(0xFFFFE6C8), 0.55), colour, colour.to(const Color(0xFF14071C), 0.62)],
          const [0, 0.4, 1],
        ),
    )
    ..drawCircle(centre + Offset(-r * 0.34, -r * 0.4), r * 0.2, Paint()..color = const Color(0xFFFFF6E6).fade(0.9))
    ..drawArc(
      Rect.fromCircle(center: centre, radius: r * 0.78),
      0.1,
      1.2,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = r * 0.16
        ..color = const Color(0xFFFFB56A).fade(0.55),
    );
}

void _robin(Canvas canvas, Offset foot) {
  canvas
    ..save()
    ..translate(foot.dx, foot.dy)
    ..scale(1.12);
  final leg = Paint()
    ..strokeWidth = 0.7
    ..color = const Color(0xFF6B4A3A);
  canvas
    ..drawLine(const Offset(-0.8, 0.6), const Offset(-1, -2.6), leg)
    ..drawLine(const Offset(1.4, 0.6), const Offset(0.8, -2.6), leg);
  final tail = Path()
    ..moveTo(-5, -5)
    ..lineTo(-13, -4.4)
    ..lineTo(-12.4, -2.2)
    ..lineTo(-4, -2.6)
    ..close();
  canvas.drawPath(tail, Paint()..color = const Color(0xFF54404A));
  final body = Path()
    ..moveTo(-6.6, -4.6)
    ..cubicTo(-6, -9.6, -2.4, -11.4, -0.8, -13.4)
    ..cubicTo(1, -16.4, 6, -16.2, 6.6, -12.2)
    ..cubicTo(7.6, -7.4, 6.4, -2, 0.6, -1.6)
    ..cubicTo(-3, -1.4, -6, -2.2, -6.6, -4.6)
    ..close();
  canvas
    ..drawPath(
        body, Paint()..shader = Gradient.linear(const Offset(-6, -12), const Offset(4, -2), const [Color(0xFF9A8B9C), Color(0xFF6A5560)]))
    ..save()
    ..clipPath(body)
    ..drawOval(const Rect.fromLTRB(-0.6, -14.2, 9.6, -3.4), Paint()..color = const Color(0xFFE8602C))
    ..drawOval(const Rect.fromLTRB(-2, -5, 7, 0.4), Paint()..color = const Color(0xFFD9CDD6))
    ..restore()
    ..drawPath(
      strokeThrough(const [Offset(-7.4, -4), Offset(-3.6, -8.8), Offset(0.4, -8), Offset(-1.4, -4.2)], closed: true),
      Paint()..color = const Color(0xFF5D4852),
    )
    ..drawCircle(const Offset(3.4, -13.1), 0.95, Paint()..color = _coal)
    ..drawCircle(const Offset(3.7, -13.4), 0.3, Paint()..color = const Color(0xFFFFFFFF));
  final beak = Path()
    ..moveTo(6.2, -13.4)
    ..lineTo(9.6, -12.4)
    ..lineTo(6.4, -11.5)
    ..close();
  canvas
    ..drawPath(beak, Paint()..color = const Color(0xFF3A2A2A))
    ..restore();
}

void _snowAtTheFoot(Canvas canvas, bool isTreeLit) {
  // Soft drifts that have gathered around him. They run out into the snow of the ground.
  for (final (points, cold, warm) in const [
    (
      [Offset(-52, 6), Offset(-40, -1), Offset(-27, -6), Offset(-15, -4), Offset(-4, -5.5), Offset(9, -2), Offset(16, 8)],
      Color(0xFF8C9EE0),
      Color(0xFF6C80CC)
    ),
    (
      [Offset(-8, 8), Offset(4, -3), Offset(17, -6.5), Offset(29, -5), Offset(39, -1), Offset(51, 6), Offset(30, 9)],
      Color(0xFF7485CC),
      Color(0xFFF2C08C)
    ),
  ]) {
    final heap = strokeThrough(points, closed: true);
    canvas
      ..saveLayer(const Rect.fromLTRB(-60, -12, 60, 14), Paint())
      ..drawPath(heap, Paint()..shader = Gradient.linear(points.first, points[5], [cold, isTreeLit ? warm : cold]))
      ..drawRect(
        const Rect.fromLTRB(-60, -12, 60, 14),
        Paint()
          ..blendMode = BlendMode.dstIn
          ..shader = Gradient.linear(const Offset(0, -6), const Offset(0, 6),
              const [Color(0xF0FFFFFF), Color(0x80FFFFFF), Color(0x1CFFFFFF), Color(0x00FFFFFF)], const [0, 0.42, 0.75, 1]),
      )
      ..restore();
  }
}
