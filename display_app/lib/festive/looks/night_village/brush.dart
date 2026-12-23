import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui';

/// The cold colours of the winter night, all of them from the moon.
abstract final class Night {
  static const skyLow = Color(0xFF2A2463);
  static const skyMid = Color(0xFF14163F);
  static const moon = Color(0xFFE9EEFF);
  static const moonlight = Color(0xFFB9C9FA);
  static const snowLit = Color(0xFFA9BCF2);
  static const snowMid = Color(0xFF6B80C6);
  static const snowShade = Color(0xFF3B4A8E);
  static const snowDeep = Color(0xFF1C2558);
}

extension Shade on Color {
  Color fade(double alpha) => withValues(alpha: alpha);
  Color to(Color other, double t) => Color.lerp(this, other, t)!;
}

double mix(double a, double b, double t) => a + (b - a) * t;

/// A bell around 0 that is 1 in the middle and about 0.6 at [width].
double bell(double distance, double width) => math.exp(-0.5 * (distance / width) * (distance / width));

/// Falls off like light: soft in the middle, long and thin outside.
Gradient lightPool(Offset centre, double radius, Color colour, {double strength = 1, double squash = 1}) {
  const steps = [0.0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1.0];
  return Gradient.radial(
    centre,
    radius,
    [for (final s in steps) colour.fade(strength * math.pow(1 - s, 2.2).toDouble())],
    steps,
    TileMode.clamp,
    squash == 1
        ? null
        : (Float64List(16)
          ..[0] = 1
          ..[5] = squash
          ..[10] = 1
          ..[13] = centre.dy * (1 - squash)
          ..[15] = 1),
  );
}

void drawLight(Canvas canvas, Offset centre, double radius, Color colour,
    {double strength = 1, double squash = 1, BlendMode blend = BlendMode.screen}) {
  canvas.drawRect(
    Rect.fromCenter(center: centre, width: radius * 2, height: radius * 2 * squash),
    Paint()
      ..shader = lightPool(centre, radius, colour, strength: strength, squash: squash)
      ..blendMode = blend,
  );
}

/// Draws what is not lit by the tree: the night lies on it, and only the moon is left. [strength] is how much of the night.
void inTheNight(Canvas canvas, Rect bounds, double strength, VoidCallback paint) {
  canvas.saveLayer(bounds, Paint());
  paint();
  canvas
    ..drawRect(
        bounds,
        Paint()
          ..blendMode = BlendMode.srcATop
          ..color = const Color(0xFF161D52).fade(strength))
    ..restore();
}

/// A soft line through all [points], as a hand would draw it.
Path strokeThrough(List<Offset> points, {bool closed = false, double tension = 0.5}) {
  final path = Path()..moveTo(points.first.dx, points.first.dy);
  Offset at(int i) => closed ? points[(i + points.length) % points.length] : points[i.clamp(0, points.length - 1)];
  final segments = closed ? points.length : points.length - 1;
  for (var i = 0; i < segments; i++) {
    final a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    final c1 = b + (c - a) * (tension / 3);
    final c2 = c - (d - b) * (tension / 3);
    path.cubicTo(c1.dx, c1.dy, c2.dx, c2.dy, c.dx, c.dy);
  }
  if (closed) path.close();
  return path;
}

/// A round shape that is not quite round.
Path blob(Offset centre, double rx, double ry, math.Random dice, {double wobble = 0.04, int points = 12}) {
  final turn = dice.nextDouble() * math.pi;
  return strokeThrough([
    for (var i = 0; i < points; i++)
      centre +
          Offset(math.cos(turn + i * 2 * math.pi / points) * rx, math.sin(turn + i * 2 * math.pi / points) * ry) *
              (1 + (dice.nextDouble() - 0.5) * 2 * wobble),
  ], closed: true, tension: 0.53);
}

/// Draws [paint] once into a picture of [size] at [pixelRatio] pixels per unit.
Image keepPicture(Size size, double pixelRatio, void Function(Canvas canvas) paint) {
  final recorder = PictureRecorder();
  final canvas = Canvas(recorder)..scale(pixelRatio);
  paint(canvas);
  final picture = recorder.endRecording();
  final image = picture.toImageSync(math.max(1, (size.width * pixelRatio).ceil()), math.max(1, (size.height * pixelRatio).ceil()));
  picture.dispose();
  return image;
}

/// Shows a picture of [keepPicture] at the upper left corner.
void drawKept(Canvas canvas, Image picture, double pixelRatio, Paint paint) {
  final pixels = Size(picture.width.toDouble(), picture.height.toDouble());
  canvas.drawImageRect(picture, Offset.zero & pixels, Offset.zero & (pixels / pixelRatio), paint);
}
