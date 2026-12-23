import 'dart:math' as math;
import 'dart:ui';

import '../../words.dart';
import '../../brush.dart';
import '../../sprites.dart';

/// Light snow in three depths over the whole screen: fine dust far away, soft flakes in the middle, and a few large ones
/// near the eye that are so faint that every word behind them stays easy to read.
class Snowfall {
  final List<_Flake> _flakes;
  final SpriteBatch _batch;
  Image? _sheet;

  Snowfall({int flakes = 66})
      : _flakes = _Flake.scatter(flakes),
        _batch = SpriteBatch(flakes);

  void paint(Canvas canvas, Size size, double seconds, {double shown = 1, List<Rect> words = const []}) {
    if (size.isEmpty) return;
    final sheet = _sheet ??= _FlakeSheet.draw();
    if (shown == 0) return;
    // The size of a flake follows the screen, not its form: the same snow on a tall and on a wide mirror.
    final unit = math.sqrt(size.width * size.height / (1080 * 1920));
    // The air drifts to and fro. This is the way it has carried the flakes so far, so it needs no memory.
    final drift = 34 * math.sin(seconds * 0.11) + 15 * math.sin(seconds * 0.27 + 1);
    _batch.clear();
    for (final f in _flakes) {
      final d = f.depth;
      final high = size.height + 40 * unit;
      final wide = size.width + 60 * unit;
      final y = (f.y * high + seconds * d.fall * f.pace * unit) % high - 20 * unit;
      final sway = d.sway * math.sin(seconds * f.tempo + f.phase);
      final x = (f.x * wide + (drift * d.wind + sway) * unit) % wide - 30 * unit;
      _batch.add(d.sprite, x, y,
          scale: d.width * f.scale * unit / d.sprite.width,
          turn: d.spin == 0 ? 0 : f.phase + seconds * d.spin * f.pace,
          rgb: 0xDDE6FF,
          alpha: d.alpha * f.shine * besideWords(x, y, d.width * f.scale * unit * 0.4, words));
    }
    _batch.draw(canvas, sheet, shown: shown);
  }

  void dispose() {
    _sheet?.dispose();
    _sheet = null;
  }
}

enum _Depth {
  far(share: 0.45, width: 5.5, fall: 17, sway: 5, wind: 0.5, spin: 0, alpha: 0.55, sprite: _FlakeSheet.dust),
  middle(share: 0.36, width: 11.5, fall: 29, sway: 11, wind: 0.9, spin: 0, alpha: 0.66, sprite: _FlakeSheet.soft),
  near(share: 0.19, width: 23, fall: 46, sway: 18, wind: 1.5, spin: 0.22, alpha: 0.50, sprite: _FlakeSheet.clump);

  final double share, width, fall, sway, wind, spin, alpha;
  final Rect sprite;

  const _Depth(
      {required this.share,
      required this.width,
      required this.fall,
      required this.sway,
      required this.wind,
      required this.spin,
      required this.alpha,
      required this.sprite});
}

class _Flake {
  final _Depth depth;
  final double x, y, pace, tempo, phase, scale, shine;

  _Flake(this.depth, this.x, this.y, math.Random dice)
      : pace = 0.8 + dice.nextDouble() * 0.4,
        tempo = 0.35 + dice.nextDouble() * 0.4,
        phase = dice.nextDouble() * 2 * math.pi,
        scale = 0.8 + dice.nextDouble() * 0.45,
        shine = 0.7 + dice.nextDouble() * 0.3;

  /// Spread evenly without a pattern: each step of the golden ratio falls into the largest gap.
  static List<_Flake> scatter(int count) {
    final dice = math.Random(31);
    final flakes = <_Flake>[];
    for (final depth in _Depth.values) {
      final n = depth == _Depth.near ? count - flakes.length : (count * depth.share).round();
      for (var i = 0; i < n; i++) {
        flakes.add(_Flake(depth, (0.17 * depth.index + i * 0.6180339887) % 1, (i + dice.nextDouble()) / n, dice));
      }
    }
    return flakes;
  }
}

abstract final class _FlakeSheet {
  static const dust = Rect.fromLTWH(0, 0, 12, 12);
  static const soft = Rect.fromLTWH(14, 0, 20, 20);
  static const clump = Rect.fromLTWH(36, 0, 32, 32);

  static Image draw() => keepPicture(const Size(68, 32), 1, (canvas) {
        const white = Color(0xFFFFFFFF);
        canvas
          ..drawCircle(dust.center, 5.5,
              Paint()..shader = Gradient.radial(dust.center, 5.5, [white, white.fade(0.75), white.fade(0)], const [0, 0.35, 1]))
          ..drawCircle(
              soft.center,
              9.5,
              Paint()
                ..shader =
                    Gradient.radial(soft.center, 9.5, [white, white.fade(0.7), white.fade(0.18), white.fade(0)], const [0, 0.35, 0.7, 1]));
        // A large flake is a loose clump of crystals, not a star.
        for (final (o, r, strength) in const [
          (Offset(0, 0), 15.5, 0.75),
          (Offset(-2.5, -2), 10.5, 0.7),
          (Offset(3.5, -1), 8.5, 0.55),
          (Offset(-0.5, 3.5), 9.0, 0.55),
        ]) {
          drawLight(canvas, clump.center + o, r, white, strength: strength, blend: BlendMode.srcOver);
        }
      });
}
