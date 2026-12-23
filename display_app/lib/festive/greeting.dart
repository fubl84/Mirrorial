import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter/painting.dart' show Axis;

import 'lettering.dart';
import 'strips.dart';

/// The colours of the greeting: from the top of the letters to the line, below their edge, and of the light around them.
typedef Ink = ({List<Color> gold, Color edge, Color glow});

/// A greeting in gold, written by a point of light. When it is written, a soft light goes over it again and again.
///
/// The words are drawn once and kept. A picture is one call for them and one for the points of light.
class Greeting {
  /// The width of its place for a height of 1.
  static const form = 5.2;

  final Ink ink;

  Greeting(this.ink);

  (Size, String)? _drawn;
  double _unit = 1;
  Offset _origin = Offset.zero;
  late Lettering _letters;
  late List<Offset> _stars;
  late List<double> _reached; // how far to the right the pen has been
  Strips? _words;
  Image? _glint;
  final Paint _shine = Paint()
    ..filterQuality = FilterQuality.low
    ..blendMode = BlendMode.plus;

  void paint(Canvas canvas, Size size, double seconds, String text, {double shown = 1, double written = 1}) {
    if (size.isEmpty) return;
    if (_drawn != (size, text)) _draw(size, text);
    if (shown == 0 || written == 0) return;

    const soft = 60.0; // pixels behind the pen in which the ink begins to shine
    const pen = 0.95; // of the time. Then the last letters come to their full light.
    final now = (math.min(1.0, written / pen) * (_reached.length - 1)).round();
    final reached = _origin.dx + _reached[now] * _unit + 2 * soft * math.max(0.0, written - pen) / (1 - pen);
    _words!.draw(
      canvas,
      (x) {
        final wave = math.sin(2 * math.pi * (seconds / 9 - x / (1.6 * size.width)));
        return ((reached - x) / soft).clamp(0.0, 1.0) * (0.91 + 0.09 * wave);
      },
      shown: shown,
    );

    if (written < 1) {
      final out = math.min(1.0, (1 - written) / (1 - pen));
      _light(canvas, _letters.pen[now], 0.9 + 0.1 * math.sin(seconds * 40), seconds, shown * out);
    }
    // One star after the other twinkles.
    for (final (i, star) in _stars.indexed) {
      final beat = math.sin(2 * math.pi * (seconds / 7 + i / _stars.length));
      if (beat > 0.6 && _origin.dx + star.dx * _unit < reached) _light(canvas, star, 0.62, 0.2 * seconds, shown * (beat - 0.6) * 2);
    }
  }

  /// A point of light at a place of the letters.
  void _light(Canvas canvas, Offset at, double scale, double turn, double strength) {
    final glint = _glint!;
    final width = glint.width * scale;
    canvas
      ..save()
      ..translate(_origin.dx + at.dx * _unit, _origin.dy + at.dy * _unit)
      ..rotate(0.12 * math.sin(turn));
    canvas.drawImageRect(
      glint,
      Offset.zero & Size(glint.width.toDouble(), glint.height.toDouble()),
      Rect.fromCenter(center: Offset.zero, width: width, height: width),
      _shine..color = Color.fromRGBO(0, 0, 0, strength.clamp(0.0, 1.0)),
    );
    canvas.restore();
  }

  void _draw(Size size, String text) {
    dispose();
    _drawn = (size, text);
    _letters = Lettering(text);
    final letters = _letters.path.getBounds();
    // The ornament hangs below the line, beside a letter that reaches down there.
    final low = [for (final point in _letters.pen) if (point.dy > 40) point.dx];
    final middle = low.isEmpty ? letters.center.dx : (low.reduce(math.max) + 60 + letters.right) / 2;
    const below = 62.0;
    final ornament = Path();
    for (final side in const [-1.0, 1.0]) {
      Offset at(double x, double y) => Offset(middle + side * x - 0.3 * -y, -y);
      ornament.addPath(
        Lettering.stroke([at(34, below), at(90, below - 26), at(150, below + 26), at(230, below), at(262, below - 10), at(268, below - 30), at(246, below - 26)]),
        Offset.zero,
      );
    }
    _stars = [..._letters.dots, Offset(middle, below)];
    final whole = letters.expandToInclude(ornament.getBounds());
    const margin = 36.0; // for the glow
    _unit = math.min(size.width / (whole.width + 2 * margin), size.height / (whole.height + 2 * margin));
    _origin = size.center(Offset.zero) - whole.center * _unit;

    var furthest = double.negativeInfinity;
    _reached = [for (final point in _letters.pen) furthest = math.max(furthest, point.dx)];

    final all = Path()
      ..addPath(_letters.path, Offset.zero)
      ..addPath(ornament, Offset.zero);
    for (final dot in _letters.dots) {
      _addStar(all, dot, 22);
    }
    _addStar(all, _stars.last, 26);
    _words = Strips(
      _keep(size, (canvas) {
        canvas
          ..translate(_origin.dx, _origin.dy)
          ..scale(_unit);
        for (final (width, strength) in const [(26.0, 0.30), (9.0, 0.38)]) {
          canvas.drawPath(
            all,
            Paint()
              ..color = ink.glow.withValues(alpha: strength)
              ..maskFilter = MaskFilter.blur(BlurStyle.normal, width),
          );
        }
        canvas
          ..drawPath(all.shift(const Offset(2.2, 3)), Paint()..color = ink.edge)
          ..drawPath(all, Paint()..shader = Gradient.linear(Offset(0, letters.top), const Offset(0, 40), ink.gold, const [0, 0.55, 1]));
      }),
      Axis.horizontal,
    );
    _glint = _keep(const Size(72, 72), (canvas) {
      const middle = Offset(36, 36);
      canvas.drawCircle(
        middle,
        30,
        Paint()
          ..shader = Gradient.radial(
            middle,
            30,
            [const Color(0xFFFFF4D8), ink.glow.withValues(alpha: 0.5), ink.glow.withValues(alpha: 0.12), ink.glow.withValues(alpha: 0)],
            const [0, 0.2, 0.55, 1],
          ),
      );
      final star = Path();
      _addStar(star, middle, 35, waist: 0.05);
      canvas.drawPath(star, Paint()..shader = Gradient.radial(middle, 35, [const Color(0xFFFFF4D8), ink.gold[1].withValues(alpha: 0.6), ink.glow.withValues(alpha: 0)], const [0, 0.3, 1]));
    });
  }

  /// A star of four points.
  static void _addStar(Path path, Offset at, double radius, {double waist = 0.2}) {
    path.moveTo(at.dx, at.dy - radius);
    for (var i = 0; i < 4; i++) {
      final between = -math.pi / 4 + i * math.pi / 2, to = i * math.pi / 2;
      final inner = at + Offset(math.cos(between), math.sin(between)) * (radius * waist);
      final point = at + Offset(math.cos(to), math.sin(to)) * radius;
      path.quadraticBezierTo(inner.dx, inner.dy, point.dx, point.dy);
    }
    path.close();
  }

  static Image _keep(Size size, void Function(Canvas canvas) paint) {
    final recorder = PictureRecorder();
    paint(Canvas(recorder));
    final picture = recorder.endRecording();
    final image = picture.toImageSync(size.width.ceil(), size.height.ceil());
    picture.dispose();
    return image;
  }

  void dispose() {
    _words?.picture.dispose();
    _glint?.dispose();
    _words = null;
    _glint = null;
    _drawn = null;
  }
}
