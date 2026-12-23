import 'dart:math' as math;
import 'dart:ui';

import 'lights.dart';
import 'palette.dart';
import 'paper.dart';
import 'spruce.dart';

/// The one decorated tree: green paper skirts with a gold thread, balls and lights, and a folded star.
///
/// The paper is unlit. Its light comes from the lights that [paint] returns and, when the tree is lit, from behind.
class ChristmasTree {
  static const _height = 170.0;
  static const _width = 124.0;

  final Offset foot;
  final bool isLit;
  final _random = math.Random(7);
  late final _spruce = Spruce(_random, foot: foot, height: _height, width: _width, count: 6, unevenness: 0.05);

  ChristmasTree(this.foot, {this.isLit = true});

  /// The part of the tree on [foot] that is below [y], up to 1 at the star.
  static double heightOf(Offset foot, double y) => (foot.dy - y) / (_height + 7);

  Offset get _star => foot + const Offset(0, -_height - 7);

  List<Light> paint(Canvas canvas) {
    if (isLit) {
      return _paint(canvas);
    }
    // The night lies on it. Only the lamps of paper can still be told apart.
    final around = Rect.fromLTRB(foot.dx - _width, 0, foot.dx + _width, foot.dy + 20);
    canvas.saveLayer(around, Paint());
    final lights = _paint(canvas);
    canvas.drawRect(
      around,
      Paint()
        ..blendMode = BlendMode.srcATop
        ..color = const Color(0x8A14214A),
    );
    canvas.restore();
    return lights;
  }

  List<Light> _paint(Canvas canvas) {
    final whole = Path();
    _spruce.addTo(whole);
    canvas.drawPath(
      whole,
      Paint()
        ..color = isLit ? const Color(0x77FFC680) : const Color(0x558FA8DC)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 9),
    );
    canvas.drawOval(
      Rect.fromCenter(center: foot.translate(0, 1), width: _width * 0.95, height: 10),
      Paint()
        ..color = const Color(0xBB0A1230)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 3),
    );
    canvas.drawPath(_spruce.trunk, Paint()..color = const Color(0xFF3B2418));
    final lights = [
      Light(LightKind.pool, foot.translate(0, -70), scale: 1.5, low: 0.10, high: 0.16, period: 7, height: 0),
      Light(LightKind.star, _star, low: 0.45, high: 0.72, period: 6.5, height: 1),
    ];
    for (final (index, skirt) in _spruce.skirts.indexed) {
      _paintSkirt(canvas, skirt);
      lights.addAll(_decorate(canvas, skirt, _spruce.skirts.length - index));
    }
    _paintStar(canvas, _star);
    return lights;
  }

  void _paintSkirt(Canvas canvas, SpruceSkirt skirt) {
    final top = Offset(0, skirt.peak.dy);
    final bottom = Offset(0, skirt.left.dy + skirt.sag);
    canvas.drawPath(
      skirt.path.shift(const Offset(0, 3)),
      Paint()
        ..color = const Color(0xBB020E0E)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 2.6),
    );
    canvas.drawPath(
      skirt.path,
      Paint()..shader = Gradient.linear(top, bottom, const [Color(0xFF0C302B), Color(0xFF175040), Color(0xFF247055)], const [0, 0.6, 1]),
    );
    // Slits along the boughs, cut with a knife: the light behind shines through.
    final slit = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = 0.8
      ..color = const Color(0x77E8C27A);
    for (final tooth in skirt.teeth) {
      canvas.drawLine(Offset.lerp(tooth, skirt.peak, 0.04)!, Offset.lerp(tooth, skirt.peak, 0.13)!, slit);
    }
    lightEdge(canvas, skirt.path, top, bottom, const [Color(0x00E8C27A), Color(0xDDF0CC88)], width: 0.8);
    canvas.drawPath(
      skirt.snow(_random, 4.4, from: 0.6),
      Paint()
        ..shader = Gradient.linear(skirt.left, skirt.right, const [
          Color(0xFFC9D4EC),
          Color(0xFF8FA5C4),
          Color(0xFF8FA5C4),
          Color(0xFFDCDDE4),
        ], const [
          0,
          0.3,
          0.7,
          1,
        ]),
    );
  }

  /// Row 1 is the top skirt.
  List<Light> _decorate(Canvas canvas, SpruceSkirt skirt, int row) {
    final thread = Path()..moveTo(skirt.onGarland(0).dx, skirt.onGarland(0).dy);
    for (var index = 1; index <= 16; index++) {
      thread.lineTo(skirt.onGarland(index / 16).dx, skirt.onGarland(index / 16).dy);
    }
    canvas.drawPath(
      thread,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 0.9
        ..color = Palette.goldPaper,
    );
    if (row > 1) {
      for (final (index, tooth) in skirt.teeth.indexed) {
        if (index.isEven == (row.isEven && skirt.teeth.length.isEven) || row == 2) {
          _paintBall(canvas, tooth.translate(0, 3.5), row > 3 ? 4.4 : 3.6, isRed: (index ~/ 2 + row).isEven);
        }
      }
    }
    final lights = <Light>[];
    for (var index = 0; index <= row; index++) {
      final at = skirt.onGarland((index + 0.5) / (row + 1));
      final kind = const [LightKind.gold, LightKind.red, LightKind.gold, LightKind.green][(index + row) % 4];
      canvas.drawCircle(at, 1.6, Paint()..color = kind.paper);
      lights.add(Light(
        kind,
        at,
        low: 0.18,
        high: 1,
        period: 3.6 + 3.4 * _random.nextDouble(),
        own: _random.nextDouble() * 2 * math.pi,
        height: heightOf(foot, at.dy),
      ));
    }
    return lights;
  }

  void _paintBall(Canvas canvas, Offset at, double radius, {required bool isRed}) {
    final ball = Path()..addOval(Rect.fromCircle(center: at, radius: radius));
    layPaper(
      canvas,
      ball,
      isRed ? Palette.redPaper : Palette.goldPaper,
      shade: isRed ? Palette.redDeep : Palette.goldDeep,
      shadeFrom: Offset(-radius * 0.35, -radius * 0.45),
      shadow: 1.4,
    );
    canvas.drawCircle(at, 0.9, Paint()..color = isRed ? const Color(0xFFFFB08C) : const Color(0xFFFFF0C4));
  }

  /// A star folded from paper with eight points: each point has a light and a dark half.
  void _paintStar(Canvas canvas, Offset center) {
    Offset corner(int index) {
      final reach = index.isOdd ? 5.4 : (index % 4 == 0 ? 17.0 : 10.5);
      final turn = -math.pi / 2 + index * math.pi / 8;
      return center + Offset(math.cos(turn), math.sin(turn)) * reach;
    }

    for (var index = 0; index < 16; index++) {
      final (from, to) = (corner(index), corner(index + 1));
      canvas.drawPath(
        Path()
          ..moveTo(center.dx, center.dy)
          ..lineTo(from.dx, from.dy)
          ..lineTo(to.dx, to.dy)
          ..close(),
        Paint()..color = index.isEven ? const Color(0xFFF7D08A) : const Color(0xFFC58337),
      );
    }
  }
}
