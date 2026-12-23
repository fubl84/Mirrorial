import 'dart:ui';

import 'lights.dart';
import 'palette.dart';
import 'paper.dart';

/// A snowman of three paper discs. He looks up to the star, holds a paper lantern, and a robin sits on his other hand.
class Snowman {
  final Offset foot;

  Snowman(this.foot);

  static const _lantern = Offset(45, -37);
  static const _snow = Color(0xFFBAC7E4);
  static const _shade = Color(0xFF7488BD);

  /// Returns the light of the lantern.
  List<Light> paint(Canvas canvas) {
    canvas.save();
    canvas.translate(foot.dx, foot.dy);
    _paintGlow(canvas);
    _paintArm(canvas, const Offset(-15, -59), const Offset(-29, -63), const Offset(-41, -75), const [Offset(-48, -77), Offset(-43, -83)]);
    _paintDisc(canvas, const Rect.fromLTRB(-27, -47, 27, 1));
    _paintDisc(canvas, const Rect.fromLTRB(-20.5, -77, 22.5, -37));
    for (final at in const [Offset(7, -56), Offset(7.5, -47), Offset(7.5, -30)]) {
      canvas.drawCircle(at, 2, Paint()..color = Palette.coal);
    }
    _paintArm(canvas, const Offset(16, -60), const Offset(31, -67), const Offset(45, -58), const [Offset(51, -62), Offset(51, -56)]);
    _paintLantern(canvas);
    canvas.save();
    canvas.translate(3, -86);
    canvas.rotate(0.09);
    _paintHead(canvas);
    canvas.restore();
    _paintScarf(canvas);
    _paintRobin(canvas, const Offset(-36, -72));
    canvas.restore();
    return [
      Light(LightKind.pool, foot + _lantern, scale: 0.62, low: 0.36, high: 0.52, period: 4.3),
      Light(LightKind.gold, foot + _lantern, low: 0.45, high: 0.75, period: 2.9, own: 1),
    ];
  }

  void _paintGlow(Canvas canvas) {
    canvas.drawPath(
      Path()
        ..addOval(const Rect.fromLTRB(-27, -47, 27, 1))
        ..addOval(const Rect.fromLTRB(-20.5, -77, 22.5, -37))
        ..addOval(const Rect.fromLTRB(-15, -112, 21, -69)),
      Paint()
        ..color = const Color(0x55FFD9A0)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 7),
    );
    canvas.drawOval(
      const Rect.fromLTRB(-36, -5, 36, 5),
      Paint()
        ..color = const Color(0xBB0A1230)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 3),
    );
  }

  void _paintDisc(Canvas canvas, Rect place) {
    final disc = Path()..addOval(place);
    layPaper(canvas, disc, _snow, shade: _shade, shadeFrom: Offset(place.width * 0.13, -place.height * 0.07), shadow: 3);
    canvas.drawPath(
      disc,
      Paint()
        ..shader = Gradient.linear(
          place.centerRight.translate(0, place.height * 0.1),
          place.center.translate(place.width * 0.05, 0),
          const [Color(0x99FFCB94), Color(0x00FFCB94)],
        ),
    );
    lightEdge(
      canvas,
      disc,
      place.centerLeft,
      place.centerRight.translate(0, -place.height * 0.2),
      const [Color(0x33C4CFE8), Color(0xFFFFE3B4)],
      width: 1.1,
    );
  }

  void _paintArm(Canvas canvas, Offset shoulder, Offset elbow, Offset hand, List<Offset> fingers) {
    final branch = Path()
      ..moveTo(shoulder.dx, shoulder.dy)
      ..quadraticBezierTo(elbow.dx, elbow.dy, hand.dx, hand.dy);
    for (final finger in fingers) {
      branch
        ..moveTo(hand.dx, hand.dy)
        ..lineTo(finger.dx, finger.dy);
    }
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round;
    canvas.drawPath(branch, line..strokeWidth = 2.6..color = const Color(0xFF4A3026));
    canvas.drawPath(branch.shift(const Offset(0, -0.8)), line..strokeWidth = 0.9..color = const Color(0xFFC49468));
  }

  void _paintLantern(Canvas canvas) {
    canvas.save();
    canvas.translate(_lantern.dx, _lantern.dy);
    canvas.drawLine(
      const Offset(0, -20),
      const Offset(0, -10),
      Paint()
        ..strokeWidth = 0.9
        ..color = Palette.goldPaper,
    );
    final body = Path()..addPolygon(const [Offset(-5, -9), Offset(5, -9), Offset(8, 0), Offset(5, 9), Offset(-5, 9), Offset(-8, 0)], true);
    canvas.drawPath(body, Paint()..shader = Gradient.radial(Offset.zero, 11, const [Color(0xFFFFE9B4), Color(0xFFF3AE52), Color(0xFFB9702F)], const [0, 0.5, 1]));
    final rib = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 0.8
      ..color = const Color(0xCC7A4418);
    canvas.drawPath(
      Path()..addPolygon(const [Offset(-2, -9), Offset(-3.2, 0), Offset(-2, 9)], false)..addPolygon(const [Offset(2, -9), Offset(3.2, 0), Offset(2, 9)], false),
      rib,
    );
    final cap = Paint()..color = Palette.goldDeep;
    canvas.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTRB(-5.6, -11, 5.6, -8.4), const Radius.circular(1)), cap);
    canvas.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTRB(-5.6, 8.4, 5.6, 11), const Radius.circular(1)), cap);
    canvas.restore();
  }

  void _paintHead(Canvas canvas) {
    _paintDisc(canvas, const Rect.fromLTRB(-17.5, -16.5, 17.5, 16.5));
    for (final eye in const [Offset(0, -3.5), Offset(9.5, -4)]) {
      canvas.drawOval(Rect.fromCenter(center: eye, width: 3.4, height: 4.4), Paint()..color = Palette.coal);
      canvas.drawCircle(eye.translate(0.6, -1), 0.8, Paint()..color = const Color(0xFFFFF1D0));
    }
    for (final cheek in const [Offset(-4, 3.5), Offset(12, 4.5)]) {
      canvas.drawCircle(cheek, 2.8, Paint()..color = const Color(0x66D9604C));
    }
    canvas.drawPath(
      Path()
        ..moveTo(-0.5, 6.5)
        ..quadraticBezierTo(4.5, 11.5, 9.5, 6.2),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeCap = StrokeCap.round
        ..strokeWidth = 1.4
        ..color = Palette.coal,
    );
    final nose = Path()
      ..moveTo(4.6, -1.6)
      ..quadraticBezierTo(14, -3.2, 21, -1.4)
      ..quadraticBezierTo(13, 2.8, 5.4, 3)
      ..quadraticBezierTo(3.4, 0.8, 4.6, -1.6)
      ..close();
    layPaper(canvas, nose, const Color(0xFFF08C3A), shade: const Color(0xFFB4551F), shadeFrom: const Offset(0, -1.6), shadow: 1.2);
    _paintHat(canvas);
  }

  void _paintHat(Canvas canvas) {
    final cap = Path()
      ..moveTo(-16, -8)
      ..cubicTo(-17, -24, -9, -33, -5, -36)
      ..cubicTo(6, -31, 15, -22, 16, -10)
      ..close();
    layPaper(canvas, cap, Palette.redPaper, shade: Palette.redDeep, shadeFrom: const Offset(6, -1), shadow: 1.5);
    lightEdge(canvas, cap, const Offset(-14, -20), const Offset(16, -22), const [Color(0x00FFD9A0), Color(0xFFFFB07A)], width: 0.8);
    canvas.save();
    canvas.translate(-0.3, -10);
    canvas.rotate(-0.05);
    final brim = Path()..addRRect(RRect.fromRectAndRadius(const Rect.fromLTRB(-18, -4, 18, 3.2), const Radius.circular(3.6)));
    layPaper(canvas, brim, _snow, shade: _shade, shadeFrom: const Offset(9, 0), shadow: 1.6);
    canvas.restore();
    final bobble = Path()..addOval(Rect.fromCircle(center: const Offset(-5.5, -37), radius: 4.6));
    layPaper(canvas, bobble, _snow, shade: _shade, shadeFrom: const Offset(2, -1.4), shadow: 1.2);
  }

  void _paintScarf(Canvas canvas) {
    canvas.save();
    canvas.translate(0, 6);
    final tail = Path()
      ..moveTo(-8, -76)
      ..cubicTo(-14, -68, -20, -62, -22, -52)
      ..lineTo(-13, -48.5)
      ..cubicTo(-11, -57, -4, -65, 1, -74)
      ..close();
    layPaper(canvas, tail, Palette.redDeep, shadow: 1.8);
    final stripe = Paint()
      ..strokeWidth = 1.2
      ..color = Palette.goldPaper;
    canvas.drawLine(const Offset(-20.8, -56.5), const Offset(-12, -53), stripe);
    for (final fringe in const [Offset(-21, -51.6), Offset(-18, -50.4), Offset(-15, -49.2)]) {
      canvas.drawLine(
        fringe,
        fringe.translate(-1.3, 3.6),
        Paint()
          ..strokeWidth = 1.2
          ..color = Palette.redDeep,
      );
    }
    final wrap = Path()
      ..moveTo(-14.5, -81)
      ..quadraticBezierTo(2, -71, 20, -80)
      ..quadraticBezierTo(22, -76, 19, -72.5)
      ..quadraticBezierTo(3, -64, -14, -73)
      ..quadraticBezierTo(-17, -77, -14.5, -81)
      ..close();
    layPaper(canvas, wrap, Palette.redPaper, shade: Palette.redDeep, shadeFrom: const Offset(5, -1.6), shadow: 1.8);
    lightEdge(canvas, wrap, const Offset(-14, -76), const Offset(20, -78), const [Color(0x00FFD9A0), Color(0xFFFFB07A)], width: 0.8);
    canvas.restore();
  }

  void _paintRobin(Canvas canvas, Offset feet) {
    canvas.save();
    canvas.translate(feet.dx, feet.dy);
    final legs = Paint()
      ..strokeWidth = 0.7
      ..color = const Color(0xFFC49468);
    canvas.drawLine(const Offset(-0.8, -3), const Offset(-1.4, 0.4), legs);
    canvas.drawLine(const Offset(1.2, -3), const Offset(1, -0.4), legs);
    final body = Path()
      ..moveTo(6.4, -8.6)
      ..cubicTo(5.8, -12.6, 0.8, -13.4, -1.2, -10.2)
      ..cubicTo(-3.4, -7.4, -7, -5.6, -11.4, -5.4)
      ..cubicTo(-7, -3.6, -4, -2.4, 0, -2.4)
      ..cubicTo(4.4, -2.6, 6.8, -5.4, 6.4, -8.6)
      ..close();
    layPaper(canvas, body, const Color(0xFF8A6A52), shadow: 1);
    canvas.drawOval(const Rect.fromLTRB(1, -9.6, 6.4, -2.8), Paint()..color = const Color(0xFFE2562F));
    canvas.drawPath(Path()..addPolygon(const [Offset(6, -10.4), Offset(9, -9.3), Offset(6.2, -8.6)], true), Paint()..color = Palette.goldPaper);
    canvas.drawCircle(const Offset(3.6, -10.4), 0.75, Paint()..color = Palette.coal);
    canvas.restore();
  }
}
