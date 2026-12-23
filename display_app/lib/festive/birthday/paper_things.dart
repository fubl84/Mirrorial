/// Small things of paper and gold for the party. Each is drawn around the point by which it hangs or lies.
library;

import 'dart:math' as math;
import 'dart:ui';

import '../brush.dart';
import '../sprites.dart';
import 'presents.dart';

/// A pennant of the garland. It hangs from its upper edge.
Sprite pennant(Color paper, Color print, Pattern pattern) => Sprite(const Rect.fromLTRB(-18, -1, 18, 46), (canvas) {
      const wide = 17.0, high = 42.0;
      final shape = Path()
        ..moveTo(-wide, 0)
        ..lineTo(wide, 0)
        ..quadraticBezierTo(wide * 0.52, high * 0.48, 0, high)
        ..quadraticBezierTo(-wide * 0.52, high * 0.48, -wide, 0)
        ..close();
      canvas
        ..save()
        ..clipPath(shape)
        ..translate(-wide, 0);
      paintPaper(canvas, const Size(2 * wide, high), paper, pattern: pattern, print: print, light: 1.02);
      canvas
        ..translate(wide, 0)
        // The paper is bent a little, so the light runs down one side of it.
        ..drawRect(const Rect.fromLTRB(-wide, 0, wide, high), Paint()..shader = Gradient.linear(const Offset(-wide, 6), const Offset(wide, 0), [const Color(0xB0000000), const Color(0x30000000), const Color(0xFFFFE8C0).fade(0.30), const Color(0x20000000), const Color(0x90000000)], const [0, 0.32, 0.58, 0.78, 1]))
        ..drawRect(const Rect.fromLTRB(-wide, 0, wide, high), Paint()..shader = Gradient.linear(const Offset(0, 4), const Offset(0, high), const [Color(0x00000000), Color(0x73000000)]))
        // Where it is folded over the cord.
        ..drawRect(const Rect.fromLTRB(-wide, 0, wide, 5), Paint()..color = PaperLight.shade(paper.to(const Color(0xFFFFFFFF), 0.10), 1.0).fade(0.9))
        ..drawRect(const Rect.fromLTRB(-wide, 5, wide, 6.6), Paint()..color = const Color(0x70000000))
        ..drawRect(const Rect.fromLTRB(-wide, 0, wide, 0.9), Paint()..color = const Color(0xFFFFF3DC).fade(0.5))
        ..restore()
        ..drawCircle(const Offset(0, high + 1), 2.2, Paint()..shader = Gradient.radial(const Offset(0.6, high + 0.2), 2.6, [PaperLight.shade(Paper.gold, 1.6), PaperLight.shade(Paper.gold, 0.5)]));
    });

/// A piece of the cord, from left to right.
const cordLength = 20.0;
final cord = Sprite(const Rect.fromLTRB(-1, -2, cordLength + 1, 2), (canvas) {
  canvas.drawLine(Offset.zero, const Offset(cordLength, 0), Paint()
    ..strokeWidth = 1.8
    ..strokeCap = StrokeCap.round
    ..color = const Color(0xFF8A6232));
  for (var x = 0.5; x < cordLength; x += 2.5) {
    canvas.drawLine(Offset(x, 0.6), Offset(x + 1.6, -0.6), Paint()
      ..strokeWidth = 0.8
      ..strokeCap = StrokeCap.round
      ..color = const Color(0xFFF2CF8A));
  }
});

/// A bow of satin.
Sprite bow(Color satin, {double size = 15}) => Sprite(Rect.fromLTRB(-size * 1.25, -size * 1.1, size * 1.25, size * 0.95), (canvas) => paintBow(canvas, Offset.zero, size, satin, const PaperLight(1), isFlat: true));

/// A strip of paper that is wound like a spring and hangs down from 0, 0.
///
/// The half of each turn that is near the eye lies in the light, the other one shows its inside in the shade. It is bright enough
/// to be seen on black, or only single pieces of paper would be left.
Sprite streamer(Color paper, double length, {int seed = 0}) => Sprite(const Rect.fromLTRB(-streamerHalf, -1, streamerHalf, 0).expandToInclude(Rect.fromLTRB(0, 0, 0, length + 9)), (canvas) {
      const wide = streamerHalf - 1.6, band = 5.8, pitch = 12.4;
      final turns = length / pitch;
      final phase = math.Random(seed).nextDouble() * 4;
      Offset at(double turn) {
        final part = turn / turns;
        // It is wound tightly at the top, opens on its way down, and rolls up at its end.
        final reach = wide * (0.60 + 0.40 * math.min(1, part * 1.8)) * (1 - 0.45 * math.max(0, part - 0.84) / 0.16);
        return Offset(-math.cos(turn * 2 * math.pi) * reach + 1.2 * math.sin(part * 5 + phase), turn * pitch + 2 * math.sin(turn * 2 * math.pi));
      }

      void half(double from, bool isNear) {
        const steps = 14;
        final upper = [for (var i = 0; i <= steps; i++) at(math.min(turns, from + 0.5 * i / steps))];
        final x = [for (final point in upper) point.dx], left = x.reduce(math.min), right = x.reduce(math.max);
        if (right - left < 0.5) return;
        final shape = Path()..addPolygon([...upper, for (final point in upper.reversed) point + const Offset(0, band)], true);
        final levels = isNear ? const [0.50, 1.02, 1.42, 1.04, 0.52] : const [0.40, 0.46, 0.50, 0.44, 0.36];
        canvas.drawPath(shape, Paint()..shader = Gradient.linear(Offset(left, 0), Offset(right, 0), [for (final level in levels) PaperLight.shade(paper, level)], const [0, 0.28, 0.56, 0.78, 1]));
        if (isNear) {
          canvas.drawPath(Path()..addPolygon([for (final point in upper) point + const Offset(0, 0.4)], false), Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = 0.7
            ..shader = Gradient.linear(Offset(left, 0), Offset(right, 0), [const Color(0x00FFFFFF), const Color(0xFFFFF4DC).fade(0.6), const Color(0x00FFFFFF)], const [0.1, 0.55, 0.9]));
        }
      }

      for (var turn = 0.5; turn < turns; turn += 1) {
        half(turn, false);
      }
      for (var turn = 0.0; turn < turns; turn += 1) {
        half(turn, true);
      }
    });

/// How far a streamer reaches to each side of its middle.
const streamerHalf = 10.0;

/// A strip of paper that lies in loops on an edge, from 0, 0 to the right.
Sprite loops(Color paper, int count) => Sprite(Rect.fromLTRB(-2, -24, 17.0 * count + 11, 3), (canvas) {
      const band = 6.0, steps = 14;
      Offset at(double turn) => Offset(turn * 17 + 9 - math.cos(turn * 2 * math.pi) * 9, -8 - math.sin(turn * 2 * math.pi - 0.4) * (7 + 2.4 * math.sin(turn * 1.9)));
      for (final isNear in const [false, true]) {
        for (var i = 0; i < count; i++) {
          final line = [for (var step = 0; step <= steps; step++) at(i + (isNear ? 0.5 : 0.0) + 0.5 * step / steps)];
          final half = Path()..addPolygon([...line, for (final point in line.reversed) point - const Offset(0, band)], true);
          final levels = isNear ? const [0.42, 0.95, 1.28, 0.9, 0.45] : const [0.40, 0.56, 0.66, 0.54, 0.38];
          canvas.drawPath(half, Paint()..shader = Gradient.linear(line.first, line.last, [for (final level in levels) PaperLight.shade(paper, level)], const [0, 0.28, 0.5, 0.74, 1]));
        }
      }
    });

enum Bit { square, round, curl }

/// A piece of confetti. In white it gets its colour when it is drawn.
Sprite confetti(Bit bit) => Sprite(const Rect.fromLTRB(-7, -5, 7, 5), (canvas) => paintConfetti(canvas, bit, const Color(0xFFFFFFFF)));

/// How far a piece reaches from its middle when it is turned.
Size reachOf(Bit bit, double turn) {
  final (wide, high) = switch (bit) { Bit.square => (4.4, 2.8), Bit.round => (3.6, 2.3), Bit.curl => (4.8, 3.2) };
  final along = math.cos(turn).abs(), across = math.sin(turn).abs();
  return Size(wide * along + high * across, wide * across + high * along);
}

void paintConfetti(Canvas canvas, Bit bit, Color paper) {
  Color lit(double level) => const Color(0xFF000000).to(paper, level);
  switch (bit) {
    case Bit.square:
      canvas.drawPath(Path()..addPolygon(const [Offset(-4, -1.6), Offset(2.6, -2.6), Offset(4.2, 1.4), Offset(-2.6, 2.4)], true), Paint()..shader = Gradient.linear(const Offset(-4, 2), const Offset(4, -2), [lit(0.43), lit(1), lit(0.72)], const [0, 0.62, 1]));
    case Bit.round:
      canvas.drawOval(const Rect.fromLTRB(-3.4, -2.1, 3.4, 2.1), Paint()..shader = Gradient.linear(const Offset(-3, 1), const Offset(3, -1), [lit(0.5), lit(1), lit(0.75)], const [0, 0.6, 1]));
    case Bit.curl:
      // A strip that has rolled up: behind, one sees its inside in the shade, and in front its outside in the light.
      Path band(double low, double high) => Path()
        ..moveTo(-4.4, -1.1)
        ..quadraticBezierTo(0, low, 4.4, -1.1)
        ..lineTo(4.4, 0.9)
        ..quadraticBezierTo(0, high, -4.4, 0.9)
        ..close();
      canvas
        ..drawPath(band(-4.6, -2.0), Paint()..color = lit(0.42))
        ..drawPath(band(2.2, 4.8), Paint()..shader = Gradient.linear(const Offset(-4.4, 0), const Offset(4.4, 0), [lit(0.55), lit(1.12), lit(0.6)], const [0, 0.6, 1]));
  }
}

/// The colours of the confetti. In the light of candles no paper is quite white.
const confettiColours = [0xFFE8405F, 0xFFF2BE5A, 0xFF2FB8B4, 0xFFB06BE0, 0xFF4F7CF0, 0xFFFF8A6A, 0xFF3FBF7F, 0xFFF3E3C6];

/// A grain of gold glitter.
void paintGrain(Canvas canvas, double strength) => canvas
  ..drawPath(Path()..addPolygon(const [Offset(0, -2.4), Offset(1.7, 0), Offset(0, 2.4), Offset(-1.7, 0)], true), Paint()..color = const Color(0xFFD9963A).fade(strength))
  ..drawPath(Path()..addPolygon(const [Offset(0, -2.4), Offset(1.7, 0), Offset(0, 0.2)], true), Paint()..color = const Color(0xFFFFEDB8).fade(strength));

/// A paper plane that flies to the right. The cord of its banner is at 0, 0.
final plane = Sprite(const Rect.fromLTRB(-3, -15, 45, 11), (canvas) {
  Path of(List<Offset> points) => Path()..addPolygon(points, true);
  const nose = Offset(43, -5), tail = Offset(3, -1);
  canvas
    ..drawPath(of(const [nose, Offset(2, -13), Offset(9, -3)]), Paint()..shader = Gradient.linear(const Offset(4, -12), const Offset(40, -4), [PaperLight.shade(Paper.cream, 0.55), PaperLight.shade(Paper.cream, 1.0)]))
    ..drawPath(of(const [nose, Offset(9, -3), Offset(11, 9)]), Paint()..shader = Gradient.linear(const Offset(10, 8), const Offset(40, -4), [PaperLight.shade(Paper.cream, 0.22), PaperLight.shade(Paper.cream, 0.5)]))
    ..drawPath(of(const [nose, Offset(9, -3), Offset(0, 5)]), Paint()..shader = Gradient.linear(const Offset(0, 5), const Offset(42, -5), [PaperLight.shade(Paper.cream, 0.8), PaperLight.shade(Paper.cream, 1.3)]))
    ..drawLine(nose, const Offset(9, -3), Paint()..strokeWidth = 0.7..color = const Color(0xFFFFFFFF).fade(0.7))
    ..drawLine(Offset.zero, tail, Paint()..strokeWidth = 0.9..color = const Color(0xFFE9D9BC));
});

/// One piece of the banner behind the plane, from its right edge at 0, 0 to the left.
const bannerPiece = 15.0;
Sprite banner(Color paper, {bool isLast = false}) => Sprite(const Rect.fromLTRB(-bannerPiece - 1, -9, 1, 9), (canvas) {
      final shape = Path()
        ..moveTo(0.4, -7.5)
        ..lineTo(-bannerPiece - 0.4, -7.5)
        ..lineTo(isLast ? -bannerPiece * 0.45 : -bannerPiece - 0.4, isLast ? 0 : -7.5)
        ..lineTo(-bannerPiece - 0.4, 7.5)
        ..lineTo(0.4, 7.5)
        ..close();
      canvas
        ..drawPath(shape, Paint()..shader = Gradient.linear(const Offset(0, -8), const Offset(0, 8), [for (final level in const [1.2, 0.95, 0.5]) PaperLight.shade(paper, level)], const [0, 0.4, 1]))
        ..drawRect(const Rect.fromLTRB(-bannerPiece * 0.45, -5.4, 0.4, -4.2), Paint()..color = PaperLight.shade(Paper.gold, 1.1))
        ..drawRect(const Rect.fromLTRB(-bannerPiece * 0.45, 4.2, 0.4, 5.4), Paint()..color = PaperLight.shade(Paper.gold, 0.8));
    });

/// A point of light in the air, white until it gets its colour.
final spark = Sprite(const Rect.fromLTRB(-8, -8, 8, 8), (canvas) {
  drawLight(canvas, Offset.zero, 8, const Color(0xFFFFFFFF), strength: 0.7, blend: BlendMode.srcOver);
  canvas.drawCircle(Offset.zero, 2.6, Paint()..shader = Gradient.radial(Offset.zero, 2.6, const [Color(0xFFFFFFFF), Color(0x80FFFFFF), Color(0x00FFFFFF)], const [0, 0.5, 1]));
});

/// The light that a spark draws behind it. It flies to the right, and is at 0, 0. In white it gets its colour when it is drawn.
Sprite streak(double length) => Sprite(Rect.fromLTRB(-length - 1, -4, 4, 4), (canvas) {
      for (final (width, strength) in const [(3.4, 0.28), (1.7, 1.0)]) {
        final shape = Path()
          ..moveTo(-length, 0)
          ..quadraticBezierTo(-length * 0.3, -width / 2, 0, -width / 2)
          ..arcToPoint(Offset(0, width / 2), radius: Radius.circular(width / 2))
          ..quadraticBezierTo(-length * 0.3, width / 2, -length, 0);
        canvas.drawPath(shape, Paint()..shader = Gradient.linear(Offset(-length, 0), Offset.zero, [const Color(0x00FFFFFF), const Color(0xFFFFFFFF).fade(0.45 * strength), const Color(0xFFFFFFFF).fade(strength)], const [0, 0.6, 1]));
      }
    });
