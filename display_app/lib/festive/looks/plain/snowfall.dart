import 'dart:math' as math;
import 'dart:ui';

import 'spark.dart';

typedef _Flake = ({double x, double y, double depth, double sway});

/// Flakes at three depths: the near ones are bigger, brighter and faster.
class Snowfall {
  final Image _spark = drawSpark(64);
  final Paint _paint = Paint()..filterQuality = FilterQuality.low;
  final List<_Flake> _flakes = _scatter(48);

  static List<_Flake> _scatter(int count) {
    final random = math.Random(24);
    return [
      for (var i = 0; i < count; i++)
        (x: random.nextDouble(), y: random.nextDouble(), depth: (1 + i % 3) / 3, sway: random.nextDouble() * math.pi * 2),
    ];
  }

  void paint(Canvas canvas, Size size, double seconds) {
    const margin = 20.0;
    final fall = size.height + margin * 2;
    canvas.drawAtlas(
      _spark,
      [
        for (final flake in _flakes)
          sparkAt(
            Offset(
              flake.x * size.width + math.sin(seconds * 0.6 + flake.sway) * 14 * flake.depth,
              (flake.y * fall + seconds * 42 * flake.depth) % fall - margin,
            ),
            6 + 12 * flake.depth,
          ),
      ],
      List.filled(_flakes.length, sparkRect),
      [for (final flake in _flakes) Color.fromRGBO(214, 228, 255, 0.2 + 0.35 * flake.depth)],
      BlendMode.modulate,
      null,
      _paint,
    );
  }

  void dispose() => _spark.dispose();
}
