import 'dart:math' as math;
import 'dart:ui';

import 'spark.dart';

/// Hills at night with snowy trees, a snowman and one tree with lights. Only the lights move.
class WinterScene {
  static const _snow = Color(0xFF8C9DB8);
  static const _shade = Color(0xFF4A5A78);
  static const _colors = [Color(0xFFFF5A4A), Color(0xFFFFC861), Color(0xFF4FD88A)];

  final Image _spark = drawSpark(64);
  final Paint _light = Paint()..filterQuality = FilterQuality.low;
  final Paint _plain = Paint();
  Image? _still;

  Image prepare(Size size) {
    _still?.dispose();
    final recorder = PictureRecorder();
    _drawStill(Canvas(recorder), size);
    final picture = recorder.endRecording();
    final image = picture.toImageSync(size.width.ceil(), size.height.ceil());
    picture.dispose();
    return _still = image;
  }

  void paint(Canvas canvas, Size size, double seconds) {
    canvas.drawImage(_still!, Offset.zero, _plain);
    final height = size.height * 0.68;
    final foot = Offset(size.width * 0.7, size.height * 0.88);
    final places = <RSTransform>[];
    final colors = <Color>[];
    for (var i = 0; i < 14; i++) {
      final down = 0.18 + 0.7 * i / 14;
      final side = math.sin(i * 2.4) * down * 0.26;
      final shine = 0.65 + 0.35 * math.sin(seconds * 1.7 + i * 1.9);
      places.add(sparkAt(foot + Offset(side * height, (down - 1) * height), height * 0.12));
      colors.add(_colors[i % _colors.length].withValues(alpha: shine));
    }
    places.add(sparkAt(foot + Offset(0, -height * 1.02), height * 0.3));
    colors.add(const Color(0xFFFFE08A));
    canvas.drawAtlas(_spark, places, List.filled(places.length, sparkRect), colors, BlendMode.modulate, null, _light);
  }

  void dispose() {
    _still?.dispose();
    _spark.dispose();
  }

  void _drawStill(Canvas canvas, Size size) {
    final (w, h) = (size.width, size.height);
    void hill(double top, double wave, double shift, Color color) {
      final path = Path()..moveTo(0, h);
      for (var x = 0.0; x <= w + 8; x += 8) {
        path.lineTo(x, h * (top + wave * math.sin(x / w * math.pi * 3 + shift)));
      }
      canvas.drawPath(path..lineTo(w, h), Paint()..color = color);
    }

    hill(0.62, 0.07, 0.4, const Color(0xFF1C2740));
    for (final (x, height) in [(0.05, 0.52), (0.13, 0.7), (0.21, 0.46), (0.47, 0.44), (0.54, 0.58), (0.86, 0.6), (0.95, 0.76)]) {
      _drawTree(canvas, Offset(w * x, h * 0.84), h * height, const Color(0xFF1B3A33), _shade);
    }
    hill(0.84, 0.03, 2.2, _shade);
    _drawTree(canvas, Offset(w * 0.7, h * 0.88), h * 0.68, const Color(0xFF1F5A3C), _snow);
    _drawSnowman(canvas, Offset(w * 0.34, h * 0.93), h * 0.5);
    hill(0.95, 0.015, 0.9, _snow);
  }

  void _drawTree(Canvas canvas, Offset foot, double height, Color green, Color snow) {
    void branch(double top, double bottom, double half, Color color) => canvas.drawPath(
          Path()
            ..moveTo(foot.dx, foot.dy - height * (1 - top))
            ..lineTo(foot.dx + height * half, foot.dy - height * (1 - bottom))
            ..lineTo(foot.dx - height * half, foot.dy - height * (1 - bottom))
            ..close(),
          Paint()..color = color,
        );
    canvas.drawRect(Rect.fromCenter(center: foot - Offset(0, height * 0.04), width: height * 0.08, height: height * 0.12), Paint()..color = const Color(0xFF3A2A22));
    for (final (top, bottom, half) in [(0.44, 0.93, 0.32), (0.22, 0.66, 0.25), (0.0, 0.4, 0.18)]) {
      branch(top, bottom, half, green);
      branch(top, top + (bottom - top) * 0.36, half * 0.36, snow);
    }
  }

  void _drawSnowman(Canvas canvas, Offset foot, double height) {
    final body = Paint()..color = const Color(0xFFA9B7CC);
    final dark = Paint()..color = const Color(0xFF141A26);
    Offset at(double x, double up) => foot + Offset(x * height, -up * height);
    canvas.drawCircle(at(0, 0.24), height * 0.27, body);
    canvas.drawCircle(at(0, 0.6), height * 0.19, body);
    canvas.drawCircle(at(0, 0.86), height * 0.14, body);
    canvas.drawRect(Rect.fromPoints(at(-0.17, 0.98), at(0.17, 0.95)), dark);
    canvas.drawRect(Rect.fromPoints(at(-0.1, 1.16), at(0.1, 0.96)), dark);
    for (final (x, up) in [(-0.05, 0.89), (0.05, 0.89), (0.0, 0.66), (0.0, 0.56)]) {
      canvas.drawCircle(at(x, up), height * 0.018, dark);
    }
    canvas.drawRect(Rect.fromPoints(at(-0.15, 0.76), at(0.15, 0.71)), Paint()..color = const Color(0xFFB5342C));
    canvas.drawPath(
      Path()..addPolygon([at(0, 0.87), at(0.13, 0.84), at(0, 0.83)], true),
      Paint()..color = const Color(0xFFE08A3C),
    );
  }
}
