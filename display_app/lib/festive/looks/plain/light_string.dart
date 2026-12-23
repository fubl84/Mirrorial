import 'dart:math' as math;
import 'dart:ui';

import 'spark.dart';

/// Red and green lights on a wire that hangs in arches. They take turns to shine.
class LightString {
  static const _colors = [Color(0xFFFF4A3D), Color(0xFF36D66B)];

  final Image _spark = drawSpark(64);
  final Paint _wire = Paint()
    ..color = const Color(0xFF2F4A38)
    ..style = PaintingStyle.stroke
    ..strokeWidth = 2;
  final Paint _light = Paint()..filterQuality = FilterQuality.low;

  void paint(Canvas canvas, Size size, double seconds) {
    final arches = math.max(1, (size.width / 270).round());
    final width = size.width / arches;
    final hook = size.height * 0.12;
    final sag = size.height * 0.4;
    const lightsPerArch = 5;

    final wire = Path()..moveTo(0, hook);
    final places = <RSTransform>[];
    final colors = <Color>[];
    for (var arch = 0; arch < arches; arch++) {
      final left = arch * width;
      wire.quadraticBezierTo(left + width / 2, hook + sag * 2, left + width, hook);
      for (var light = 0; light < lightsPerArch; light++) {
        final along = (light + 0.5) / lightsPerArch;
        final y = hook + sag * 4 * along * (1 - along) + size.height * 0.12;
        final index = arch * lightsPerArch + light;
        final shine = 0.6 + 0.4 * math.sin(seconds * math.pi / 2 + (index.isEven ? 0 : math.pi));
        places.add(sparkAt(Offset(left + along * width, y), size.height * 0.75));
        colors.add(_colors[index % _colors.length].withValues(alpha: shine));
      }
    }
    canvas.drawPath(wire, _wire);
    canvas.drawAtlas(_spark, places, List.filled(places.length, sparkRect), colors, BlendMode.modulate, null, _light);
  }

  void dispose() => _spark.dispose();
}
