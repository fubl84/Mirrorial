import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui';

import '../brush.dart';

/// Deep papers and bright ribbons: on the black glass a present is as light as the lamp that shines on it, not more.
abstract final class Paper {
  static const ruby = Color(0xFFC0213F);
  static const petrol = Color(0xFF0F7C86);
  static const plum = Color(0xFF7B3FA8);
  static const night = Color(0xFF2B4CB8);
  static const emerald = Color(0xFF15804F);
  static const honey = Color(0xFFD98A1E);
  static const rose = Color(0xFFD9527F);
  static const gold = Color(0xFFF2BE5A);
  static const silver = Color(0xFFC9D3E8);
  static const coral = Color(0xFFFF7A5C);
  static const mint = Color(0xFF7FE0C0);
  static const sky = Color(0xFF7FC4F5);
  static const cream = Color(0xFFF3E3C6);
}

enum Pattern { plain, stripes, dots, stars, checks, hearts }

enum Wrap { box, tin, bag, pouch, bonbon }

/// How a present looks. Its size is in units: at the clock a unit is a pixel.
class Present {
  final Wrap wrap;
  final double width, height;
  final Color paper, ribbon, print;
  final Pattern pattern;

  /// How far it is turned, from -1 to 1. A present that stands straight looks like a picture of one.
  final double yaw;

  /// Something stands on it, so the ribbon is tied in front.
  final bool carries;

  const Present(this.wrap, this.width, this.height, this.paper, this.ribbon,
      {this.pattern = Pattern.plain, this.print = Paper.gold, this.yaw = 0.4, this.carries = false});

  double get _depth => switch (wrap) { Wrap.box => width * _boxDepth, Wrap.bag => width * _bagDepth, _ => 0 };

  /// How wide it is to the eye.
  double get breadth => _depth == 0 ? width : (width + 2.6) * math.cos(yaw) + (_depth + 2.6) * math.sin(yaw).abs();

  /// How far its nearest corner lies below the middle of its floor.
  double get overhang => switch (wrap) {
        Wrap.box || Wrap.bag => (math.sin(yaw).abs() * width + math.cos(yaw) * _depth) / 2 * _sinPitch,
        Wrap.tin => width / 2 * _sinPitch,
        _ => 0,
      };

  /// The middle of its lid, where its bow is and where another present can stand.
  double get lid => -overhang - height * (_depth == 0 && wrap != Wrap.tin ? 1 : _cosPitch);

  /// The bow of one that carries another lies flat.
  Rect get bounds => Rect.fromLTRB(-breadth / 2 - 6, lid - overhang - (carries ? 3 : 24), breadth / 2 + 6, 3);
}

/// Draws a present that stands on the floor at 0, 0. [side] is where the light is: 1 on the right, -1 on the left.
void paintPresent(Canvas canvas, Present present, {double side = 1}) {
  final light = PaperLight(side);
  switch (present.wrap) {
    case Wrap.box:
      _box(canvas, present, light);
    case Wrap.tin:
      _tin(canvas, present, light);
    case Wrap.bag:
      _bag(canvas, present, light);
    case Wrap.pouch:
      _pouch(canvas, present, light);
    case Wrap.bonbon:
      _bonbon(canvas, present, light);
  }
}

const _boxDepth = 0.82, _bagDepth = 0.5;
const _pitch = 0.30;
final _sinPitch = math.sin(_pitch), _cosPitch = math.cos(_pitch);

/// The light of the time: beside the presents, a little above and in front of them.
class PaperLight {
  final double side;

  const PaperLight(this.side);

  /// How bright a wall is that looks to x (right), y (up) and z (to the eye).
  double on(double x, double y, double z) => 0.26 + 0.98 * math.max(0, (0.66 * side * x + 0.50 * y + 0.56 * z));

  static Color shade(Color colour, double light) {
    final deep = Color.from(alpha: 1, red: colour.r * 0.10, green: colour.g * 0.07, blue: colour.b * 0.16 + 0.02);
    return light <= 1 ? deep.to(colour, light) : colour.to(const Color(0xFFFFF1D6), math.min(1, (light - 1) * 0.9));
  }
}

/// One wall, as the eye sees it: a sloping piece of paper with its own light.
class _Wall {
  final Offset origin, across, down; // on the screen, for one unit of the wall
  final double width, height, light;

  const _Wall(this.origin, this.across, this.down, this.width, this.height, this.light);

  void paint(Canvas canvas, void Function(Canvas canvas) draw) {
    canvas
      ..save()
      ..transform(Float64List(16)
        ..[0] = across.dx
        ..[1] = across.dy
        ..[4] = down.dx
        ..[5] = down.dy
        ..[10] = 1
        ..[12] = origin.dx
        ..[13] = origin.dy
        ..[15] = 1)
      ..clipRect(Rect.fromLTWH(-0.3, -0.3, width + 0.6, height + 0.6));
    draw(canvas);
    canvas.restore();
  }

  Rect get whole => Rect.fromLTWH(-0.5, -0.5, width + 1, height + 1);
}

/// A block of [width], [height] and [depth] that is turned by [yaw], with its lower edge at [low].
class _Block {
  final double width, height, depth, low;
  final double _sin, _cos;
  final PaperLight light;

  _Block(this.width, this.height, this.depth, double yaw, this.light, {this.low = 0})
      : _sin = math.sin(yaw),
        _cos = math.cos(yaw);

  Offset at(double x, double y, double z) => Offset(x * _cos + z * _sin, -(low + y) * _cosPitch + (-x * _sin + z * _cos) * _sinPitch);

  _Wall get front => _Wall(at(-width / 2, height, depth / 2), Offset(_cos, -_sin * _sinPitch), Offset(0, _cosPitch), width, height, light.on(_sin, 0, _cos));

  /// The wall beside it that can be seen.
  _Wall get flank => _sin > 0
      ? _Wall(at(-width / 2, height, -depth / 2), Offset(_sin, _cos * _sinPitch), Offset(0, _cosPitch), depth, height, light.on(-_cos, 0, _sin))
      : _Wall(at(width / 2, height, depth / 2), Offset(-_sin, -_cos * _sinPitch), Offset(0, _cosPitch), depth, height, light.on(_cos, 0, -_sin));

  _Wall get top => _Wall(at(-width / 2, height, -depth / 2), Offset(_cos, -_sin * _sinPitch), Offset(_sin, _cos * _sinPitch), width, depth, light.on(0, 1, 0));

  /// How far its nearest corner hangs below its middle.
  double get overhang => (_sin.abs() * width / 2 + _cos * depth / 2) * _sinPitch;
}

void _box(Canvas canvas, Present p, PaperLight light) {
  final yaw = p.yaw;
  final depth = p.width * _boxDepth;
  final lidHigh = math.min(10.0, p.height * 0.26);
  final body = _Block(p.width, p.height - lidHigh, depth, yaw, light);
  final lid = _Block(p.width + 2.6, lidHigh, depth + 2.6, yaw, light, low: p.height - lidHigh);
  final ribbon = math.max(5.0, p.width * 0.15);
  canvas
    ..save()
    ..translate(0, -body.overhang);
  for (final (block, isLid) in [(body, false), (lid, true)]) {
    for (final wall in [block.flank, block.front]) {
      wall.paint(canvas, (canvas) {
        _papered(canvas, wall, p, isLid);
        _ribbon(canvas, Rect.fromLTWH((wall.width - ribbon) / 2, 0, ribbon, wall.height), p.ribbon, wall.light);
        if (!isLid) {
          // The lid throws a shadow, and the floor takes the light away.
          canvas
            ..drawRect(Rect.fromLTWH(-1, -1, wall.width + 2, 5),
                Paint()..shader = Gradient.linear(Offset.zero, const Offset(0, 4), [const Color(0xB0000000), const Color(0x00000000)]))
            ..drawRect(wall.whole,
                Paint()..shader = Gradient.linear(Offset(0, wall.height * 0.35), Offset(0, wall.height), [const Color(0x00000000), const Color(0x8C000000)]));
        } else {
          canvas.drawRect(Rect.fromLTWH(0, 0, wall.width, 0.9), Paint()..color = const Color(0xFFFFF6E6).fade(0.32 * math.min(1, wall.light)));
        }
      });
    }
  }
  final top = lid.top;
  top.paint(canvas, (canvas) {
    _papered(canvas, top, p, true);
    _ribbon(canvas, Rect.fromLTWH((top.width - ribbon) / 2, 0, ribbon, top.height), p.ribbon, top.light);
    canvas
      ..save()
      ..translate(top.width, 0)
      ..rotate(math.pi / 2);
    _ribbon(canvas, Rect.fromLTWH((top.height - ribbon) / 2, 0, ribbon, top.width), p.ribbon, top.light);
    canvas.restore();
  });
  if (p.carries) {
    paintBow(canvas, lid.at(0, lidHigh * 0.2, lid.depth / 2), p.width * 0.23, p.ribbon, light, isFlat: true);
  } else {
    paintBow(canvas, lid.at(0, lidHigh, 0), math.min(19, p.width * 0.36), p.ribbon, light);
  }
  canvas.restore();
}

/// The paper on a wall, with its print.
void _papered(Canvas canvas, _Wall wall, Present p, bool isLid) => paintPaper(canvas, Size(wall.width, wall.height),
    isLid ? p.paper.to(const Color(0xFFFFFFFF), 0.06) : p.paper, pattern: p.pattern, print: p.print, light: wall.light);

/// A sheet of paper with its print, from 0, 0. [light] is how bright it is, 1 is its own colour.
void paintPaper(Canvas canvas, Size size, Color paper, {Pattern pattern = Pattern.plain, Color print = Paper.gold, double light = 1}) {
  canvas.drawRect((Offset.zero & size).inflate(0.5), Paint()..color = PaperLight.shade(paper, light));
  final ink = Paint()..color = PaperLight.shade(print, light).fade(0.92);
  final (w, h) = (size.width, size.height);
  switch (pattern) {
    case Pattern.plain:
      break;
    case Pattern.stripes:
      for (var x = -h; x < w + h; x += 8) {
        canvas.drawPath(Path()..addPolygon([Offset(x, h), Offset(x + 3, h), Offset(x + 3 + h * 0.6, 0), Offset(x + h * 0.6, 0)], true), ink);
      }
    case Pattern.dots:
      for (var row = 0; row * 7.0 < h + 7; row++) {
        for (var x = row.isEven ? 3.0 : 7.5; x < w + 3; x += 9) {
          canvas.drawCircle(Offset(x, 3 + row * 7.0), 1.7, ink);
        }
      }
    case Pattern.stars:
      for (var row = 0; row * 10.0 < h + 10; row++) {
        for (var x = row.isEven ? 5.0 : 11.0; x < w + 5; x += 12) {
          canvas.drawPath(star(Offset(x, 5 + row * 10.0), 3.4, turn: row + x), ink);
        }
      }
    case Pattern.checks:
      final soft = Paint()..color = ink.color.fade(0.34);
      for (var x = 2.0; x < w; x += 10) {
        canvas.drawRect(Rect.fromLTWH(x, -1, 4.5, h + 2), soft);
      }
      for (var y = 2.0; y < h; y += 10) {
        canvas.drawRect(Rect.fromLTWH(-1, y, w + 2, 4.5), soft);
      }
    case Pattern.hearts:
      for (var row = 0; row * 10.0 < h + 10; row++) {
        for (var x = row.isEven ? 5.0 : 11.0; x < w + 5; x += 12) {
          canvas.drawPath(_heart(Offset(x, 4 + row * 10.0), 3.0), ink);
        }
      }
  }
}

/// A star of five points.
Path star(Offset at, double radius, {double turn = 0, double waist = 0.45}) => Path()
  ..addPolygon([
    for (var i = 0; i < 10; i++)
      at + Offset(math.sin(turn + i * math.pi / 5), -math.cos(turn + i * math.pi / 5)) * (i.isEven ? radius : radius * waist),
  ], true);

Path _heart(Offset at, double r) => Path()
  ..moveTo(at.dx, at.dy + r)
  ..cubicTo(at.dx - r * 1.6, at.dy, at.dx - r * 0.9, at.dy - r * 1.3, at.dx, at.dy - r * 0.35)
  ..cubicTo(at.dx + r * 0.9, at.dy - r * 1.3, at.dx + r * 1.6, at.dy, at.dx, at.dy + r);

/// Satin: a bright line in the middle and darker edges, and the shadow that it throws on the paper.
void _ribbon(Canvas canvas, Rect band, Color colour, double light) {
  canvas
    ..drawRect(band.inflate(0.9), Paint()..color = const Color(0x55000000))
    ..drawRect(
      band,
      Paint()
        ..shader = Gradient.linear(band.centerLeft, band.centerRight, [
          PaperLight.shade(colour, light * 0.62),
          PaperLight.shade(colour, light * 1.02),
          PaperLight.shade(colour, light * 1.42),
          PaperLight.shade(colour, light * 0.95),
          PaperLight.shade(colour, light * 0.55),
        ], const [0, 0.22, 0.42, 0.7, 1]),
    );
}

/// Two loops, two tails and a knot. [size] is the length of a loop.
void paintBow(Canvas canvas, Offset at, double size, Color colour, PaperLight light, {bool isFlat = false}) {
  canvas
    ..save()
    ..translate(at.dx, at.dy)
    ..scale(size, isFlat ? size * 0.86 : size);
  Color lit(double level) => PaperLight.shade(colour, level);
  for (final way in [-light.side, light.side]) {
    canvas
      ..save()
      ..scale(way, 1);
    // The tail.
    final tail = Path()
      ..moveTo(0, -0.05)
      ..cubicTo(0.3, 0.02, 0.5, 0.24, 0.62, isFlat ? 0.78 : 0.5)
      ..lineTo(0.76, isFlat ? 0.56 : 0.34)
      ..lineTo(0.98, isFlat ? 0.62 : 0.36)
      ..cubicTo(0.78, 0.12, 0.45, -0.12, 0, -0.18)
      ..close();
    canvas.drawPath(tail, Paint()..shader = Gradient.linear(Offset.zero, const Offset(0.9, 0.5), [lit(0.45), lit(way == light.side ? 1.05 : 0.7)]));
    // The loop: the inside first, then the outside around it.
    final loop = Path()
      ..moveTo(0, -0.06)
      ..cubicTo(0.24, -0.78, 1.02, -1.06, 1.12, -0.56)
      ..cubicTo(1.2, -0.16, 0.56, 0.02, 0, -0.06)
      ..close();
    final isLit = way == light.side;
    canvas
      ..drawPath(
          loop,
          Paint()
            ..shader = Gradient.radial(const Offset(0.62, -0.62), 0.78, [lit(isLit ? 1.55 : 1.15), lit(isLit ? 1.0 : 0.74), lit(0.36)], const [0, 0.45, 1]))
      ..drawPath(
          Path()
            ..moveTo(0.3, -0.2)
            ..cubicTo(0.5, -0.5, 0.92, -0.7, 0.98, -0.48)
            ..cubicTo(1.0, -0.24, 0.62, -0.12, 0.3, -0.2)
            ..close(),
          Paint()..color = lit(isLit ? 0.40 : 0.26))
      ..restore();
  }
  canvas
    ..drawOval(
        const Rect.fromLTRB(-0.2, -0.3, 0.2, 0.1),
        Paint()
          ..shader = Gradient.radial(Offset(0.07 * light.side, -0.16), 0.26, [lit(1.5), lit(0.9), lit(0.42)], const [0, 0.5, 1]))
    ..restore();
}

/// The colours around something round, from its left end to its right one.
Gradient _around(double left, double right, Color colour, PaperLight light, {double strength = 1}) {
  final colours = [for (final level in const [0.26, 0.50, 0.84, 1.16, 0.96, 0.58]) PaperLight.shade(colour, level * strength)];
  const stops = [0.0, 0.24, 0.52, 0.76, 0.90, 1.0];
  return light.side > 0
      ? Gradient.linear(Offset(left, 0), Offset(right, 0), colours, stops)
      : Gradient.linear(Offset(right, 0), Offset(left, 0), colours, stops);
}

void _tin(Canvas canvas, Present p, PaperLight light) {
  final r = p.width / 2, flat = r * _sinPitch * 0.95;
  final lidHigh = math.min(10.0, p.height * 0.3);
  canvas
    ..save()
    ..translate(0, -flat);
  Path drum(double r, double top, double bottom) => Path()
    ..moveTo(-r, -top)
    ..lineTo(-r, -bottom)
    ..arcTo(Rect.fromLTRB(-r, -bottom - r * _sinPitch, r, -bottom + r * _sinPitch), math.pi, -math.pi, false)
    ..lineTo(r, -top)
    ..arcTo(Rect.fromLTRB(-r, -top - r * _sinPitch, r, -top + r * _sinPitch), 0, math.pi, false)
    ..close();
  final high = p.height * _cosPitch;
  final body = drum(r - 1, high - lidHigh + 1, 0);
  canvas
    ..save()
    ..clipPath(body)
    ..drawPath(body, Paint()..shader = _around(-r, r, p.paper, light));
  // The print goes around: it gets narrow at the sides.
  final ink = Paint()..shader = _around(-r, r, p.print, light);
  for (var i = -5; i <= 5; i++) {
    final angle = i * 0.32;
    final x = math.sin(angle) * r, narrow = math.cos(angle), sag = math.cos(angle) * flat;
    if (narrow < 0.1) continue;
    switch (p.pattern) {
      case Pattern.stripes:
        canvas.drawRect(Rect.fromCenter(center: Offset(x, -high / 2), width: 3.4 * narrow, height: 2 * high), ink);
      case Pattern.plain:
        break;
      case _:
        for (var row = 0; row < 7; row++) {
          final at = Offset(x, sag - 4 - row * 8.0 - (i.isOdd ? 4 : 0));
          canvas
            ..save()
            ..translate(at.dx, at.dy)
            ..scale(narrow, 1);
          p.pattern == Pattern.stars ? canvas.drawPath(star(Offset.zero, 3.2, turn: i * 1.0), ink) : canvas.drawCircle(Offset.zero, 1.8, ink);
          canvas.restore();
        }
    }
  }
  final ribbon = math.max(5.0, p.width * 0.14);
  canvas
    ..drawRect(Rect.fromLTRB(-ribbon / 2 - 0.8, -high, ribbon / 2 + 0.8, flat), Paint()..color = const Color(0x55000000))
    ..drawRect(Rect.fromLTRB(-ribbon / 2, -high, ribbon / 2, flat), Paint()..shader = _around(-ribbon * 0.5, ribbon * 0.5, p.ribbon, light, strength: 1.15))
    ..drawRect(Rect.fromLTRB(-r, -high, r, -high + lidHigh + flat + 3), Paint()..shader = Gradient.linear(Offset(0, -high + lidHigh + flat - 1), Offset(0, -high + lidHigh + flat + 3), [const Color(0xA8000000), const Color(0x00000000)]))
    ..drawRect(Rect.fromLTRB(-r, -high, r, flat), Paint()..shader = Gradient.linear(Offset(0, -high * 0.6), Offset(0, flat), [const Color(0x00000000), const Color(0x8C000000)]))
    ..restore();
  final lid = drum(r + 0.8, high, high - lidHigh);
  canvas
    ..drawPath(lid, Paint()..shader = _around(-r, r, p.paper.to(const Color(0xFFFFFFFF), 0.07), light))
    ..save()
    ..clipPath(lid)
    ..drawRect(Rect.fromLTRB(-ribbon / 2, -high, ribbon / 2, 0), Paint()..shader = _around(-ribbon * 0.5, ribbon * 0.5, p.ribbon, light, strength: 1.2))
    ..restore();
  final cover = Rect.fromLTRB(-r - 0.8, -high - r * _sinPitch, r + 0.8, -high + r * _sinPitch);
  final onTop = light.on(0, 1, 0);
  canvas
    ..drawOval(cover, Paint()..color = PaperLight.shade(p.paper.to(const Color(0xFFFFFFFF), 0.06), onTop))
    ..save()
    ..clipPath(Path()..addOval(cover))
    ..drawRect(Rect.fromLTRB(-ribbon / 2, cover.top, ribbon / 2, cover.bottom), Paint()..color = PaperLight.shade(p.ribbon, onTop * 1.2))
    ..drawRect(Rect.fromLTRB(cover.left, -high - ribbon * 0.16, cover.right, -high + ribbon * 0.16), Paint()..color = PaperLight.shade(p.ribbon, onTop * 1.05))
    ..restore()
    ..drawArc(cover.deflate(0.4), 0, math.pi, false, Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 0.8
      ..color = const Color(0xFFFFF6E6).fade(0.3));
  if (p.carries) {
    paintBow(canvas, Offset(0, -high + flat + lidHigh * 0.55), p.width * 0.22, p.ribbon, light, isFlat: true);
  } else {
    paintBow(canvas, Offset(0, -high), math.min(19, p.width * 0.36), p.ribbon, light);
  }
  canvas.restore();
}

void _bag(Canvas canvas, Present p, PaperLight light) {
  final bag = _Block(p.width, p.height, p.width * _bagDepth, p.yaw, light);
  canvas
    ..save()
    ..translate(0, -bag.overhang);
  void handle(double z, double level) {
    final from = bag.at(-p.width * 0.22, p.height, z), to = bag.at(p.width * 0.22, p.height, z);
    final middle = Offset.lerp(from, to, 0.5)! - Offset(0, p.width * 0.42);
    canvas.drawPath(
      Path()
        ..moveTo(from.dx, from.dy + 2)
        ..cubicTo(from.dx, middle.dy, to.dx, middle.dy, to.dx, to.dy + 2),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.7
        ..color = PaperLight.shade(p.ribbon, level),
    );
  }

  handle(-bag.depth / 2, 0.55);
  // Tissue paper looks out.
  final dice = math.Random(3);
  for (final (lift, level) in const [(0.30, 0.62), (0.20, 1.0)]) {
    final left = bag.at(-p.width / 2, p.height, lift > 0.25 ? -bag.depth / 3 : bag.depth / 4), right = bag.at(p.width / 2, p.height, lift > 0.25 ? -bag.depth / 3 : bag.depth / 4);
    final tufts = Path()..moveTo(left.dx, left.dy + 4);
    for (var i = 0; i <= 6; i++) {
      final foot = Offset.lerp(left, right, i / 6)!;
      final up = i.isOdd ? p.height * (lift + 0.08 * dice.nextDouble()) : p.height * 0.05;
      tufts.lineTo(foot.dx + (dice.nextDouble() - 0.5) * 3, foot.dy - up);
    }
    tufts
      ..lineTo(right.dx, right.dy + 4)
      ..close();
    canvas.drawPath(tufts, Paint()..shader = Gradient.linear(Offset(0, left.dy - p.height * 0.32), Offset(0, left.dy + 2), [PaperLight.shade(p.print, level * 1.05), PaperLight.shade(p.print, level * 0.45)]));
  }
  for (final wall in [bag.flank, bag.front]) {
    wall.paint(canvas, (canvas) {
      _papered(canvas, wall, p, false);
      if (wall.width == bag.depth) {
        // The fold in the side.
        canvas.drawRect(Rect.fromLTWH(wall.width / 2, 0, wall.width / 2, wall.height), Paint()..color = const Color(0x38000000));
      }
      canvas
        ..drawRect(Rect.fromLTWH(0, 0, wall.width, 0.9), Paint()..color = const Color(0xFFFFF6E6).fade(0.35 * math.min(1, wall.light)))
        ..drawRect(wall.whole, Paint()..shader = Gradient.linear(Offset(0, wall.height * 0.3), Offset(0, wall.height), [const Color(0x00000000), const Color(0x90000000)]));
    });
  }
  handle(bag.depth / 2, 1.1);
  canvas.restore();
}

void _pouch(Canvas canvas, Present p, PaperLight light) {
  final r = p.width / 2, neck = p.height * 0.70;
  Path sack(double r) => Path()
    ..moveTo(-3.4, -neck)
    ..cubicTo(-r * 0.7, -neck * 0.93, -r * 1.12, -neck * 0.62, -r, -neck * 0.32)
    ..cubicTo(-r * 0.9, -neck * 0.04, -r * 0.55, 0, 0, 0)
    ..cubicTo(r * 0.55, 0, r * 0.9, -neck * 0.04, r, -neck * 0.32)
    ..cubicTo(r * 1.12, -neck * 0.62, r * 0.7, -neck * 0.93, 3.4, -neck)
    ..close();
  final shape = sack(r);
  final hot = Offset(r * 0.42 * light.side, -neck * 0.62);
  // The paper above the ribbon opens like a flower.
  for (final (wide, high, level) in const [(1.0, 1.0, 0.5), (0.78, 0.88, 0.95)]) {
    final top = Path()..moveTo(-2.6, -neck + 1);
    const points = 7;
    for (var i = 0; i < points; i++) {
      final t = i / (points - 1) * 2 - 1;
      final up = -neck - (p.height - neck) * high * (1 - 0.35 * t * t);
      top
        ..lineTo(t * r * 0.62 * wide, up + (i.isOdd ? 3 : 0))
        ..lineTo((t + 0.16) * r * 0.6 * wide, up + 2.4);
    }
    top
      ..lineTo(2.6, -neck + 1)
      ..close();
    canvas.drawPath(top, Paint()..shader = Gradient.linear(Offset(0, -p.height), Offset(0, -neck), [PaperLight.shade(p.paper, level * 1.2), PaperLight.shade(p.paper, level * 0.4)]));
  }
  canvas
    ..save()
    ..clipPath(shape)
    ..drawPath(shape, Paint()..shader = Gradient.radial(hot, r * 1.9, [PaperLight.shade(p.paper, 1.25), PaperLight.shade(p.paper, 0.86), PaperLight.shade(p.paper, 0.4), PaperLight.shade(p.paper, 0.2)], const [0, 0.34, 0.74, 1]));
  final ink = Paint()..shader = Gradient.radial(hot, r * 1.9, [PaperLight.shade(p.print, 1.2), PaperLight.shade(p.print, 0.9), PaperLight.shade(p.print, 0.35)], const [0, 0.4, 1]);
  if (p.pattern != Pattern.plain) {
    for (var row = 0; row < 6; row++) {
      for (var i = -3; i <= 3; i++) {
        final at = Offset(i * r * 0.34 + (row.isOdd ? r * 0.17 : 0), -4 - row * 6.6);
        p.pattern == Pattern.stars ? canvas.drawPath(star(at, 3.2, turn: row + i * 1.0), ink) : canvas.drawCircle(at, 1.7, ink);
      }
    }
  }
  // The folds run together at the ribbon.
  for (var i = -4; i <= 4; i++) {
    final foot = i / 4 * r * 1.05;
    final fold = Path()
      ..moveTo(i * 0.7, -neck)
      ..quadraticBezierTo(foot * 0.8, -neck * 0.86, foot, -neck * (0.44 + 0.05 * (i % 3)));
    canvas.drawPath(
        fold,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.1
          ..strokeCap = StrokeCap.round
          ..shader = Gradient.linear(Offset(0, -neck), Offset(0, -neck * 0.45), i.isEven ? [const Color(0x90000000), const Color(0x00000000)] : [const Color(0xFFFFF2DC).fade(0.42), const Color(0x00FFF2DC)]));
  }
  canvas
    ..drawRect(Rect.fromLTRB(-r * 1.2, -neck * 0.5, r * 1.2, 1), Paint()..shader = Gradient.linear(Offset(0, -neck * 0.5), Offset.zero, [const Color(0x00000000), const Color(0x90000000)]))
    ..restore()
    ..drawRRect(RRect.fromLTRBR(-4.4, -neck - 1.8, 4.4, -neck + 2.2, const Radius.circular(1.6)), Paint()..shader = _around(-4.4, 4.4, p.ribbon, light, strength: 1.2));
  paintBow(canvas, Offset(0, -neck + 0.6), p.width * 0.27, p.ribbon, light, isFlat: true);
}

void _bonbon(Canvas canvas, Present p, PaperLight light) {
  final r = p.height / 2, half = p.width * 0.29;
  canvas
    ..save()
    ..translate(0, -r)
    ..rotate(-0.05 * light.side);
  Gradient round(Color colour, double r, [double strength = 1]) => Gradient.linear(Offset(0, -r), Offset(0, r),
      [for (final level in const [0.95, 1.3, 0.86, 0.42, 0.2]) PaperLight.shade(colour, level * strength)], const [0, 0.22, 0.5, 0.8, 1]);
  for (final way in const [-1.0, 1.0]) {
    final level = way == light.side ? 1.0 : 0.62;
    final end = Path()
      ..moveTo(way * half, -2.4)
      ..lineTo(way * p.width * 0.47, -r * 0.92)
      ..lineTo(way * p.width * 0.44, -r * 0.46)
      ..lineTo(way * p.width * 0.5, -r * 0.1)
      ..lineTo(way * p.width * 0.44, r * 0.26)
      ..lineTo(way * p.width * 0.47, r * 0.82)
      ..lineTo(way * half, 2.4)
      ..close();
    canvas.drawPath(end, Paint()..shader = round(p.paper, r, level));
    for (final slope in const [-0.6, -0.15, 0.35]) {
      canvas.drawLine(Offset(way * half, slope * 2), Offset(way * p.width * 0.45, slope * r), Paint()
        ..strokeWidth = 0.9
        ..color = const Color(0x66000000));
    }
  }
  final body = RRect.fromLTRBR(-half, -r, half, r, Radius.circular(r * 0.55));
  canvas
    ..save()
    ..clipRRect(body)
    ..drawRRect(body, Paint()..shader = round(p.paper, r));
  final ink = Paint()..shader = round(p.print, r);
  for (var x = -half - 2 * r; x < half + r; x += 11) {
    canvas.drawPath(
        Path()
          ..moveTo(x, r)
          ..quadraticBezierTo(x + r * 0.2, 0, x + r * 1.1, -r)
          ..lineTo(x + r * 1.1 + 4.6, -r)
          ..quadraticBezierTo(x + r * 0.2 + 4.6, 0, x + 4.6, r)
          ..close(),
        ink);
  }
  canvas
    ..drawOval(Rect.fromCenter(center: Offset(half * 0.3 * light.side, -r * 0.52), width: half * 1.1, height: r * 0.26), Paint()..color = const Color(0xFFFFFFFF).fade(0.3))
    ..restore();
  for (final way in const [-1.0, 1.0]) {
    canvas.drawRRect(RRect.fromLTRBR(way * half - 2.4, -4.6, way * half + 2.4, 4.6, const Radius.circular(1.8)), Paint()..shader = round(p.ribbon, 4.6, way == light.side ? 1.15 : 0.8));
  }
  canvas.restore();
}
