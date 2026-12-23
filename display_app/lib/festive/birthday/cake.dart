import 'dart:math' as math;
import 'dart:ui';

import '../alphabet.dart';
import '../brush.dart';
import '../lettering.dart';
import '../sprites.dart';
import 'presents.dart';

/// The cake with its candles, seen a little from above like the presents. It stands on the floor at 0, 0.
abstract final class Cake {
  static const _plate = 74.0, _low = 60.0, _high = 42.0; // the radii
  static const _plateUp = 27.0, _lowUp = 60.0, _highUp = 89.0; // how far above the floor their tops are
  static const _flat = 0.25; // a circle that lies

  static const bounds = Rect.fromLTRB(-76, -101, 76, 6);

  /// [light] is how much of the candles is on it: 1 is all, 0 is a cake in a dark room.
  static Sprite sprite({required bool isLit}) => Sprite(bounds, (canvas) => isLit ? _paint(canvas) : inTheNight(canvas, bounds, 0.80, () => _paint(canvas)));

  /// The feet of the candles, from the back to the front. A number stands in the middle, with small candles beside it.
  static List<({Offset foot, String? digit, Color wax})> candles(int? age) {
    const waxes = [Paper.mint, Paper.gold, Paper.coral, Paper.sky, Paper.rose];
    Offset on(double x, double depth) => Offset(x, -_highUp + depth * _high * _flat);
    final digits = age == null || age < 1 || age > 199 ? '' : '$age';
    if (digits.isEmpty) {
      return [
        for (final (i, (x, depth)) in const [(-13.0, -0.62), (14.0, -0.60), (-28.0, 0.05), (28.0, 0.08), (0.0, 0.42)].indexed) (foot: on(x, depth), digit: null, wax: waxes[i]),
      ];
    }
    final wide = digits.length * 21.0, beside = wide / 2 + (digits.length == 1 ? 7 : 5);
    return [
      if (digits.length < 3)
        for (final (i, side) in const [-1.0, 1.0].indexed) (foot: on(side * beside, -0.35), digit: null, wax: waxes[i * 3]),
      for (final (i, digit) in digits.split('').indexed) (foot: on((i + 0.5) * 21 - wide / 2, 0.18), digit: digit, wax: const Color(0xFF1FB9BE)),
      if (digits.length == 1)
        for (final (i, side) in const [-1.0, 1.0].indexed) (foot: on(side * 30, 0.12), digit: null, wax: waxes[i * 2]),
    ];
  }

  static const _candle = 25.0, _digit = 33.0;

  /// Where the flame of a candle burns, seen from its foot.
  static Offset wick(String? digit) => digit == null ? const Offset(0, -_candle - 4) : Offset(digit == '7' || digit == '5' ? 2.5 : 0, -_digit - 8);

  static Sprite candle(String? digit, Color wax) =>
      digit == null ? Sprite(const Rect.fromLTRB(-4, -_candle - 6, 4, 3), (canvas) => _paintCandle(canvas, wax)) : Sprite(const Rect.fromLTRB(-13, -_digit - 10, 14, 3), (canvas) => _paintDigit(canvas, digit, wax));

  static void _paintCandle(Canvas canvas, Color wax) {
    const half = 2.5;
    final body = RRect.fromLTRBAndCorners(-half, -_candle, half, 0, bottomLeft: const Radius.circular(1.6), bottomRight: const Radius.circular(1.6), topLeft: const Radius.circular(1), topRight: const Radius.circular(1));
    canvas
      ..drawOval(const Rect.fromLTRB(-3.6, -1.6, 3.6, 1.4), Paint()..color = const Color(0x66401020))
      ..save()
      ..clipRRect(body)
      ..drawRRect(body, Paint()..shader = Gradient.linear(const Offset(-half, 0), const Offset(half, 0), [PaperLight.shade(Paper.cream, 0.55), PaperLight.shade(Paper.cream, 1.15), PaperLight.shade(Paper.cream, 0.6)], const [0, 0.45, 1]));
    // A coloured band goes round and round.
    for (var y = -_candle - 4; y < 4; y += 6.4) {
      canvas.drawPath(
          Path()..addPolygon([Offset(-half, y + 3.4), Offset(half, y), Offset(half, y + 2.9), Offset(-half, y + 6.3)], true),
          Paint()..shader = Gradient.linear(const Offset(-half, 0), const Offset(half, 0), [PaperLight.shade(wax, 0.6), PaperLight.shade(wax, 1.12), PaperLight.shade(wax, 0.55)], const [0, 0.45, 1]));
    }
    canvas
      // The wax shines where the flame is near, and it is darker at the foot.
      ..drawRect(const Rect.fromLTRB(-3, -_candle, 3, 0), Paint()..shader = Gradient.linear(const Offset(0, -_candle), Offset.zero, [const Color(0xFFFFE3A0).fade(0.85), const Color(0xFFFFC46A).fade(0.2), const Color(0x38000000)], const [0, 0.35, 1]))
      ..restore();
    _paintWick(canvas, const Offset(0, -_candle));
  }

  static void _paintWick(Canvas canvas, Offset at) => canvas.drawLine(
      at + const Offset(0, 0.6),
      at - const Offset(-0.3, 4),
      Paint()
        ..strokeWidth = 1.1
        ..strokeCap = StrokeCap.round
        ..color = const Color(0xFF4A2A1E));

  /// A number of wax with a golden edge.
  static void _paintDigit(Canvas canvas, String digit, Color wax) {
    final (curves, wide) = alphabet[digit]!;
    final line = Path();
    for (final stroke in Lettering.along(curves)) {
      line.moveTo(stroke.first.dx, -stroke.first.dy);
      for (final point in stroke.skip(1)) {
        line.lineTo(point.dx, -point.dy);
      }
    }
    Paint pen(double width, [Shader? shader, Color? colour]) => Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = width
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..shader = shader
      ..color = colour ?? const Color(0xFFFFFFFF);
    const high = 152.0;
    canvas
      ..drawOval(const Rect.fromLTRB(-7, -2, 7, 1.6), Paint()..color = const Color(0x66401020))
      ..drawLine(const Offset(0, -6), const Offset(0, -0.4), Paint()..strokeWidth = 2.2..color = const Color(0xFFD9B27A));
    _paintWick(canvas, wick(digit) + const Offset(0, 4));
    canvas
      ..save()
      ..translate(0, -5)
      ..scale((_digit - 5) / high)
      ..translate(-wide! / 2 + 2, 0)
      ..drawPath(line, pen(44, Gradient.linear(const Offset(0, -high), const Offset(0, 0), const [Color(0xFFFFE9B0), Color(0xFFE0A03E), Color(0xFF8A5418)], const [0, 0.5, 1])))
      ..drawPath(line, pen(29, Gradient.linear(const Offset(0, -high), const Offset(0, 0), [PaperLight.shade(wax, 1.5), PaperLight.shade(wax, 1.0), PaperLight.shade(wax, 0.55)], const [0, 0.45, 1])))
      ..drawPath(line.shift(const Offset(-3, -4)), pen(5, null, const Color(0x73FFFFFF)))
      ..restore();
  }

  static void _paint(Canvas canvas) {
    _paintStand(canvas);
    _paintTier(canvas, _low, _plateUp, _lowUp, light: 0.86);
    _paintRibbon(canvas);
    _paintCream(canvas, isBehind: true);
    _paintTier(canvas, _high, _lowUp - 1, _highUp, light: 1.06);
    _paintGlaze(canvas);
    _paintCream(canvas, isBehind: false);
  }

  static Rect _circle(double radius, double up) => Rect.fromCenter(center: Offset(0, -up), width: 2 * radius, height: 2 * radius * _flat);

  static void _paintStand(Canvas canvas) {
    Shader metal(double half, double level) => Gradient.linear(Offset(-half, 0), Offset(half, 0),
        [for (final part in const [0.28, 0.62, 1.12, 0.74, 0.34]) PaperLight.shade(Paper.gold, part * level)], const [0, 0.22, 0.48, 0.74, 1]);
    final foot = Path()
      ..moveTo(-5, -_plateUp + 2)
      ..cubicTo(-5, -10, -8, -6, -30, -3)
      ..arcToPoint(const Offset(30, -3), radius: const Radius.elliptical(30, 7.5), clockwise: false)
      ..cubicTo(8, -6, 5, -10, 5, -_plateUp + 2)
      ..close();
    canvas
      ..drawPath(foot, Paint()..shader = metal(30, 0.74))
      ..drawOval(_circle(_plate, _plateUp - 3), Paint()..shader = metal(_plate, 0.55))
      ..drawOval(_circle(_plate, _plateUp), Paint()..shader = metal(_plate, 0.95))
      ..drawOval(_circle(_plate - 3, _plateUp + 0.4), Paint()..shader = Gradient.radial(const Offset(0, -_plateUp), _plate, [const Color(0xFF3A2410), const Color(0xFF8A5E2A), const Color(0xFFD9A24E)], const [0.62, 0.9, 1], TileMode.clamp, null));
  }

  static Path _wall(double radius, double from, double to) => Path()
    ..moveTo(-radius, -to)
    ..lineTo(-radius, -from)
    ..arcTo(_circle(radius, from), math.pi, -math.pi, false)
    ..lineTo(radius, -to)
    ..arcTo(_circle(radius, to), 0, math.pi, false)
    ..close();

  static const _cream = Color(0xFFFFE3B2), _shade = Color(0xFF7E3420);

  /// A round of cake in cream. The candles light it from above.
  static void _paintTier(Canvas canvas, double radius, double from, double to, {required double light}) {
    final wall = _wall(radius, from, to);
    Color lit(double level) => _shade.to(_cream, level * light);
    canvas
      ..drawPath(wall, Paint()..shader = Gradient.linear(Offset(-radius, 0), Offset(radius, 0), [lit(0.12), lit(0.52), lit(0.86), lit(0.90), lit(0.60), lit(0.16)], const [0, 0.17, 0.42, 0.58, 0.82, 1]))
      ..save()
      ..clipPath(wall)
      ..drawRect(Rect.fromLTRB(-radius, -to, radius, -from + radius * _flat),
          Paint()..shader = Gradient.linear(Offset(0, -to), Offset(0, -from + radius * _flat), const [Color(0x00301008), Color(0x24301008), Color(0xA8240A0C)], const [0, 0.42, 1]))
      ..restore()
      ..drawOval(
          _circle(radius, to),
          Paint()
            ..shader = Gradient.radial(Offset(0, -to), radius, [const Color(0xFFFFF0CC).fade(1), lit(0.98), lit(0.74), lit(0.5)], const [0, 0.35, 0.8, 1], TileMode.clamp));
  }

  static void _paintRibbon(Canvas canvas) {
    const from = _plateUp + 0.5, to = _plateUp + 9;
    canvas.drawPath(_wall(_low + 0.6, from, to), Paint()..shader = Gradient.linear(const Offset(-_low, 0), const Offset(_low, 0), [for (final level in const [0.2, 0.6, 1.0, 1.2, 0.8, 0.25]) PaperLight.shade(Paper.ruby, level)], const [0, 0.2, 0.42, 0.56, 0.8, 1]));
    for (final up in const [to, from]) {
      canvas.drawArc(
          _circle(_low + 0.6, up),
          0,
          math.pi,
          false,
          Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1.1
            ..shader = Gradient.linear(const Offset(-_low, 0), const Offset(_low, 0), [for (final level in const [0.25, 1.0, 1.25, 0.4]) PaperLight.shade(Paper.gold, level)], const [0, 0.35, 0.55, 1]));
    }
    paintBow(canvas, const Offset(0, -_plateUp + _low * _flat - 5.4), 11, Paper.gold, const PaperLight(1), isFlat: true);
  }

  /// Raspberry glaze has run over the edge of the upper round.
  static void _paintGlaze(Canvas canvas) {
    const radius = _high + 0.7;
    const drops = [5.0, 12.0, 7.5, 16.0, 9.0, 13.5, 6.0, 15.0, 9.5, 11.5, 5.5];
    Offset on(double part, double down) {
      final angle = math.pi - part * math.pi; // from the left to the right along the front
      return Offset(math.cos(angle) * radius, -_highUp + math.sin(angle) * radius * _flat + down * (0.55 + 0.45 * math.sin(angle)));
    }

    final edge = Path()..moveTo(-radius, -_highUp);
    for (final (i, drop) in drops.indexed) {
      final a = i / drops.length, b = (i + 1) / drops.length, wide = b - a;
      final left = on(a + 0.18 * wide, drop), right = on(a + 0.82 * wide, drop), next = on(b, 3.2);
      final start = on(a + 0.10 * wide, drop * 0.45), end = on(a + 0.90 * wide, drop * 0.45);
      edge
        ..quadraticBezierTo(start.dx, start.dy - 1.5, left.dx, left.dy - 1)
        ..quadraticBezierTo((left.dx + right.dx) / 2, math.max(left.dy, right.dy) + 3.6, right.dx, right.dy - 1)
        ..quadraticBezierTo(end.dx, end.dy - 1.5, next.dx, next.dy);
    }
    final glaze = Path()
      ..addPath(edge, Offset.zero)
      ..lineTo(radius, -_highUp)
      ..arcTo(_circle(radius, _highUp), 0, -math.pi, false)
      ..close();
    const berry = Color(0xFFD0224E);
    canvas
      ..drawPath(glaze.shift(const Offset(0, 1.6)), Paint()..color = const Color(0x66200818))
      ..drawPath(glaze, Paint()..shader = Gradient.linear(const Offset(-radius, 0), const Offset(radius, 0), [for (final level in const [0.22, 0.6, 0.98, 1.06, 0.72, 0.26]) PaperLight.shade(berry, level)], const [0, 0.18, 0.42, 0.58, 0.82, 1]))
      // The top lies in the light of the candles.
      ..drawOval(
          _circle(radius - 0.8, _highUp),
          Paint()
            ..shader = Gradient.radial(const Offset(0, -_highUp), radius, [const Color(0xFFFFB58A), const Color(0xFFF0587A), const Color(0xFFC72450), const Color(0xFF8E1238)], const [0, 0.32, 0.75, 1]))
      ..drawArc(_circle(radius - 0.6, _highUp - 0.5), 0.15, math.pi - 0.3, false, Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.1
        ..shader = Gradient.linear(const Offset(-radius, 0), const Offset(radius, 0), const [Color(0x00FFD9C0), Color(0xB0FFD9C0), Color(0xD0FFE9D0), Color(0x00FFD9C0)], const [0, 0.35, 0.58, 1]));
    for (final (i, drop) in drops.indexed) {
      final at = on((i + 0.38) / drops.length, drop - 1.6);
      canvas.drawOval(Rect.fromCenter(center: at, width: 1.5, height: math.min(5, drop * 0.36)), Paint()..color = const Color(0xFFFFF0E4).fade(0.62 * math.sin((i + 0.5) / drops.length * math.pi)));
    }
  }

  /// Dabs of cream on the lower round, every other one with a berry.
  static void _paintCream(Canvas canvas, {required bool isBehind}) {
    const count = 16, radius = (_low + _high) / 2 + 1;
    final all = [for (var i = 0; i < count; i++) (i, (i + 0.5) / count * 2 * math.pi)].where((dab) => (math.sin(dab.$2) < 0) == isBehind).toList()
      ..sort((a, b) => math.sin(a.$2).compareTo(math.sin(b.$2)));
    for (final (i, angle) in all) {
      final at = Offset(math.cos(angle) * radius, -_lowUp + math.sin(angle) * radius * _flat);
      final light = 0.62 + 0.36 * math.cos(angle * 2 + math.pi).abs() * 0.4 + 0.18 * math.sin(angle);
      Color lit(double level) => _shade.to(const Color(0xFFFFEBCB), level * light);
      canvas.drawOval(Rect.fromCenter(center: at + const Offset(0, 1), width: 13, height: 5), Paint()..color = const Color(0x50300C18));
      for (final (up, wide, high) in const [(1.8, 11.4, 5.6), (4.6, 8.2, 4.8), (7.0, 4.8, 4.0)]) {
        final dab = Rect.fromCenter(center: at - Offset(0, up), width: wide, height: high);
        canvas.drawOval(dab, Paint()..shader = Gradient.radial(dab.center + const Offset(0.6, -1.4), wide * 0.62, [lit(1.12), lit(0.86), lit(0.36)], const [0, 0.5, 1]));
      }
      if (i.isEven) _paintBerry(canvas, at - const Offset(0, 8.6), 4.6, light);
    }
  }

  static void _paintBerry(Canvas canvas, Offset at, double radius, double light) {
    const berry = Color(0xFFD81F4A);
    canvas.drawCircle(at, radius, Paint()..color = PaperLight.shade(berry, 0.4 * light));
    for (final (x, y) in const [(-0.62, 0.30), (0.62, 0.30), (0.0, 0.56), (-0.40, -0.18), (0.40, -0.18), (0.0, 0.14), (0.0, -0.56)]) {
      final drop = at + Offset(x, y) * radius;
      canvas.drawCircle(
          drop, radius * 0.42, Paint()..shader = Gradient.radial(drop + const Offset(0.2, -0.4) * radius * 0.4, radius * 0.5, [PaperLight.shade(berry, 1.75 * light), PaperLight.shade(berry, 1.05 * light), PaperLight.shade(berry, 0.35 * light)], const [0, 0.42, 1]));
    }
  }

  /// A flame with its wick at 0, 0.
  static final flame = Sprite(const Rect.fromLTRB(-6, -19, 6, 4), (canvas) {
    Path drop(double wide, double from, double to) => Path()
      ..moveTo(0.3, -to)
      ..cubicTo(wide * 0.45, -to * 0.62, wide, -to * 0.42, wide * 0.94, -from - (to - from) * 0.18)
      ..cubicTo(wide * 0.8, -from + 1.2, -wide * 0.8, -from + 1.2, -wide * 0.94, -from - (to - from) * 0.18)
      ..cubicTo(-wide, -to * 0.45, -wide * 0.3, -to * 0.6, 0.3, -to)
      ..close();
    canvas
      ..drawPath(drop(5.2, -2, 18), Paint()..shader = Gradient.linear(const Offset(0, -18), const Offset(0, 2), [const Color(0xFFFF7A1E).fade(0.0), const Color(0xFFFF8A22).fade(0.85), const Color(0xFFFFA63A), const Color(0xFF5A6BFF).fade(0.55)], const [0, 0.3, 0.78, 1]))
      ..drawPath(drop(3.7, -1, 14.5), Paint()..shader = Gradient.linear(const Offset(0, -14.5), const Offset(0, 1), const [Color(0xFFFFC552), Color(0xFFFFE9A0), Color(0xFFFFFBE8), Color(0xFFFFD98A)], const [0, 0.35, 0.68, 1]));
  });

  /// The light around all of the flames. Each flame gives a part of it, but one picture is enough for them, as they stand close
  /// together. Its middle is at 0, 0.
  static Sprite glow(List<Offset> flames) {
    const far = 28.0;
    final middle = middleOf(flames), places = [for (final flame in flames) flame - middle];
    final room = places.map((at) => Rect.fromCircle(center: at, radius: far)).reduce((a, b) => a.expandToInclude(b));
    return Sprite(room, (canvas) {
      for (final at in places) {
        drawLight(canvas, at, far, const Color(0xFFFFA544), strength: 0.55, blend: BlendMode.srcOver);
      }
    });
  }

  static Offset middleOf(List<Offset> places) => places.reduce((a, b) => a + b) / places.length.toDouble();

  static final smoke = Sprite(const Rect.fromLTRB(-7, -7, 7, 7), (canvas) => drawLight(canvas, Offset.zero, 7, const Color(0xFFC9C3D8), strength: 0.55, blend: BlendMode.srcOver));
}
