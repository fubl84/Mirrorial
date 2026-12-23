import 'dart:math' as math;
import 'dart:ui';

import '../../words.dart';
import 'palette.dart';
import 'sprites.dart';

/// Light snow in three depths: far dots, soft flakes, and a few cut paper stars close to the glass.
class Snowfall {
  /// Flakes come and go this far outside, so that none pops up at the edge.
  static const _margin = 16.0;

  static const _depths = [
    _Depth(sprites: [0], share: 0.48, speed: 17, sway: 9, alpha: 0.5, smallest: 0.65),
    _Depth(sprites: [1], share: 0.34, speed: 29, sway: 16, alpha: 0.58, smallest: 0.65),
    _Depth(sprites: [2, 3], share: 0.18, speed: 44, sway: 26, alpha: 0.55, smallest: 0.65),
  ];

  /// Of the four sprites.
  static const _radii = [3.6, 6.2, 12.0, 12.0];

  Size? _size;
  SpriteSheet? _sheet;
  late SpriteBatch _batch;
  List<_Flake> _flakes = const [];

  final _keep = Paint()..filterQuality = FilterQuality.low;

  void paint(Canvas canvas, Size size, double seconds, {double shown = 1, List<Rect> words = const []}) {
    if (size.isEmpty) {
      return;
    }
    if (size != _size) {
      _prepare(size);
    }
    if (shown == 0) {
      return;
    }
    _keep.color = Color.fromRGBO(0, 0, 0, shown);
    final way = size.height + 2 * _margin;
    final gust = math.sin(2 * math.pi * seconds / 37) + 0.5 * math.sin(2 * math.pi * seconds / 13);
    for (final flake in _flakes) {
      final y = (flake.y * way + flake.speed * seconds) % way - _margin;
      final x = flake.x * size.width + flake.depth.sway * (math.sin(2 * math.pi * seconds / flake.period + flake.own) + 0.8 * gust);
      _batch.add(
        flake.sprite,
        x,
        y,
        scale: flake.scale,
        turn: flake.own + flake.spin * seconds,
        alpha: flake.depth.alpha * besideWords(x, y, flake.scale * _radii[flake.sprite], words),
      );
    }
    _batch.draw(canvas, _keep);
  }

  void _prepare(Size size) {
    dispose();
    _size = size;
    _sheet = SpriteSheet([
      _dot(_radii[0]),
      _dot(_radii[1]),
      Sprite(const Rect.fromLTRB(-13, -13, 13, 13), (canvas) => _paintCutFlake(canvas, const [(0.45, 3.2), (0.72, 2.4)])),
      Sprite(const Rect.fromLTRB(-13, -13, 13, 13), (canvas) => _paintCutFlake(canvas, const [(0.6, 4.2)])),
    ]);
    final random = math.Random(12);
    final count = (size.width * size.height / 30000).round().clamp(40, 70);
    _flakes = [
      for (final depth in _depths)
        for (var index = 0; index < (count * depth.share).round(); index++)
          _Flake(
            depth: depth,
            sprite: depth.sprites[index % depth.sprites.length],
            // A column for each flake and golden steps downwards, so that they do not fall in clumps.
            x: (index + random.nextDouble()) / (count * depth.share).round(),
            y: (index * 0.618034 + 0.25 * random.nextDouble()) % 1,
            speed: depth.speed * (0.8 + 0.4 * random.nextDouble()),
            scale: depth.smallest + (1 - depth.smallest) * random.nextDouble(),
            own: random.nextDouble() * 2 * math.pi,
            period: 7 + 6 * random.nextDouble(),
            spin: (random.nextDouble() - 0.5) * 0.5,
          ),
    ];
    _batch = SpriteBatch(_sheet!, _flakes.length);
  }

  static Sprite _dot(double radius) => Sprite(Rect.fromCircle(center: Offset.zero, radius: radius), (canvas) {
        canvas.drawCircle(
          Offset.zero,
          radius,
          Paint()
            ..shader = Gradient.radial(Offset.zero, radius, [
              Palette.snow,
              Palette.snow.withValues(alpha: 0.75),
              Palette.snow.withValues(alpha: 0),
            ], const [
              0,
              0.45,
              1,
            ]),
        );
      });

  /// Six arms with twigs. [twigs] says where on the arm they grow and how long they are.
  static void _paintCutFlake(Canvas canvas, List<(double, double)> twigs) {
    const arm = 11.6;
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = 1.3
      ..color = Palette.snow;
    for (var index = 0; index < 6; index++) {
      canvas.save();
      canvas.rotate(index * math.pi / 3);
      canvas.drawLine(const Offset(0, -2), const Offset(0, -arm), line);
      for (final (place, length) in twigs) {
        for (final side in const [-1, 1]) {
          canvas.drawLine(Offset(0, -arm * place), Offset(side * length * 0.87, -arm * place - length * 0.5), line);
        }
      }
      canvas.restore();
    }
    canvas.drawCircle(Offset.zero, 2.6, line);
  }

  void dispose() {
    _sheet?.dispose();
    _sheet = null;
    _size = null;
    _flakes = const [];
  }
}

class _Depth {
  final List<int> sprites;
  final double share;
  final double speed;
  final double sway;
  final double alpha;
  final double smallest;

  const _Depth({
    required this.sprites,
    required this.share,
    required this.speed,
    required this.sway,
    required this.alpha,
    required this.smallest,
  });
}

class _Flake {
  final _Depth depth;
  final int sprite;
  final double x;
  final double y;
  final double speed;
  final double scale;
  final double own;
  final double period;
  final double spin;

  const _Flake({
    required this.depth,
    required this.sprite,
    required this.x,
    required this.y,
    required this.speed,
    required this.scale,
    required this.own,
    required this.period,
    required this.spin,
  });
}
