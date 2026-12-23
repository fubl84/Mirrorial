import 'dart:math' as math;
import 'dart:ui';

import '../brush.dart';
import '../sprites.dart';
import '../words.dart';
import 'hourly_show.dart';
import 'paper_things.dart';

/// Three small fireworks in the free room of the mirror, and confetti that comes down after them.
///
/// Every spark is a small sprite, so all of them are one draw call. A spark goes out when it comes near a word.
class Fireworks {
  static const _rise = 0.9, _burst = 2.6; // seconds
  static const _outer = 58, _sparks = _outer + 20, _pieces = 56;

  /// From left to right in the room, how high, and the colours: of the sparks on the outside, and of those in the middle.
  static const _shots = [
    (0.24, 0.45, 0xFFC25A, 0xFFF1CC),
    (0.76, 0.38, 0x46D8CF, 0xFFE3A0),
    (0.50, 0.44, 0xFF5F86, 0xC79BFF),
  ];

  static const _glowing = 48.0;
  static const _spark = 'spark', _glow = 'glow', _streaks = [120.0, 92.0, 70.0, 52.0, 38.0, 27.0, 18.0];

  final _batch = SpriteBatch(_shots.length * (2 * _sparks + 12) + _pieces);
  SpriteSheet<Object>? _sheet;

  void paint(Canvas canvas, Rect room, HourlyShow show, List<Rect> words, {double shown = 1, bool hasConfetti = true}) {
    final sheet = _sheet ??= SpriteSheet<Object>({
      _spark: spark,
      _glow: Sprite(Rect.fromCircle(center: Offset.zero, radius: _glowing), (canvas) => drawLight(canvas, Offset.zero, _glowing, const Color(0xFFFFFFFF), strength: 0.6, blend: BlendMode.srcOver)),
      for (final length in _streaks) length: streak(length),
      for (final bit in Bit.values) bit: confetti(bit).times(1.7),
    });
    _batch.clear();
    void put(Object name, Offset at, double size, double alpha, int rgb, {double turn = 0, double radius = 6}) {
      if (!room.contains(at)) return;
      final free = besideWords(at.dx, at.dy, radius, words);
      if (free * alpha > 0.01) sheet.add(_batch, name, at.dx, at.dy, scale: size, alpha: free * alpha, rgb: rgb, turn: turn);
    }

    /// A spark with the light that it draws behind it, from where it was a moment ago.
    void fly(Offset at, Offset before, double size, double alpha, int head, int tail) {
      final way = at - before;
      final length = _streaks.firstWhere((length) => length * size <= way.distance, orElse: () => 0);
      if (length > 0) put(length, at, size, 0.9 * alpha, tail, turn: way.direction, radius: math.min(length * size, 40) + 3);
      put(_spark, at, 0.9 * size, alpha, head);
    }

    if (hasConfetti) _addConfetti(put, room, show.seconds);
    final reach = math.min(room.height * 0.5, math.min(room.width * 0.24, 185.0)), size = (reach / 150).clamp(0.55, 1.15);
    for (final (i, (x, y, outer, inner)) in _shots.indexed) {
      final time = show.seconds - HourlyShow.rockets[i];
      if (time < 0 || time > _rise + _burst) continue;
      final top = Offset(room.left + x * room.width, room.top + math.max(y * room.height, reach * 0.86));
      if (time < _rise) {
        // It goes up, slows down, and loses sparks on its way.
        Offset on(double time) {
          final part = time / _rise;
          return Offset(top.dx + 5 * math.sin(part * 9 + i) * (1 - part), mix(room.bottom - 6, top.dy, 1 - (1 - part) * (1 - part)));
        }

        for (var j = 1; j <= 10; j++) {
          final since = j * 0.05;
          if (since < time) put(_spark, on(time - since) + Offset(3 * math.sin(j * 5.1 + i), 60 * since * since), 0.5 * size, 0.75 * (1 - j / 11), 0xF0A040);
        }
        fly(on(time), on(math.max(0, time - 0.16)), size, 1, 0xFFF4DC, 0xFFC470);
        continue;
      }
      final open = time - _rise, old = open / _burst;
      final glow = math.min(_glowing * (1.2 + reach / 85 * math.min(1, open * 3)), distanceToWords(top.dx, top.dy, words) - 14);
      if (glow > 0) put(_glow, top, glow / _glowing, math.max(0, 1 - open * 1.7), outer, radius: glow);
      final dice = math.Random(7 + i);
      for (var j = 0; j < _sparks; j++) {
        final isInner = j >= _outer, count = isInner ? _sparks - _outer : _outer, number = isInner ? j - _outer : j;
        // Evenly on a ball that is seen from the side: many at its rim, and some that come towards the eye.
        final lift = 1 - 2 * (number + 0.5) / count, angle = number * 2.39996 + i, wide = math.sqrt(1 - lift * lift);
        final phase = dice.nextDouble(), far = reach * (isInner ? 0.42 : 1) * (0.9 + 0.16 * dice.nextDouble());
        final way = Offset(math.cos(angle) * wide, -lift);
        Offset on(double open) => top + way * (far * (1 - math.exp(-2.7 * open))) + Offset(0, 0.12 * reach * open * open);
        final twinkle = old < 0.4 ? 1.0 : 0.62 + 0.38 * math.sin(open * 24 + phase * 40);
        final alpha = (old < 0.35 ? 1.0 : math.pow(1 - (old - 0.35) / 0.65, 1.1 + phase).toDouble()) * twinkle, colour = isInner ? inner : outer;
        fly(on(open), on(math.max(0, open - 0.42)), size, alpha, open < 0.22 ? 0xFFFFFF : _paler(colour), colour);
      }
    }
    _batch.draw(canvas, sheet.image, shown: shown);
  }

  /// The head of a spark is hotter than the light behind it.
  static int _paler(int rgb) => (rgb & 0xFEFEFE) ~/ 2 + 0x7F7F7F;

  void _addConfetti(void Function(Object name, Offset at, double size, double alpha, int rgb, {double turn, double radius}) put, Rect room, double seconds) {
    final dice = math.Random(4);
    for (var i = 0; i < _pieces; i++) {
      final from = 5.4 + 5.0 * dice.nextDouble(), x = (i * 0.618 + 0.1) % 1, pace = 62 + 40 * dice.nextDouble(), phase = dice.nextDouble() * 7;
      final time = seconds - from;
      if (time < 0) continue;
      final y = time * pace, part = y / room.height;
      if (part > 1) continue;
      final turned = math.sin(time * 5 + phase); // it turns over again and again
      put(Bit.values[i % 3], Offset(room.left + x * room.width + 16 * math.sin(time * 1.7 + phase), room.top + y), 0.45 + 0.55 * turned.abs(),
          math.min(1, time * 3) * math.min(1, (1 - part) * 5) * (0.62 + 0.38 * turned.abs()), confettiColours[i % confettiColours.length] & 0xFFFFFF, turn: phase + time * 1.4);
    }
  }

  void dispose() {
    _sheet?.dispose();
    _sheet = null;
  }
}
