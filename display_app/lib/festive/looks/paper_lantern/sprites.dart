import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui';

/// Draws [paint] once and keeps it.
Image keepPicture(Size size, void Function(Canvas canvas) paint) {
  final recorder = PictureRecorder();
  paint(Canvas(recorder));
  final picture = recorder.endRecording();
  final image = picture.toImageSync(math.max(1, size.width.ceil()), math.max(1, size.height.ceil()));
  picture.dispose();
  return image;
}

/// A small drawing around the point (0, 0). [pivot] is the point that a [SpriteBatch] places and turns.
class Sprite {
  final Rect bounds;
  final Offset pivot;
  final void Function(Canvas canvas) draw;

  const Sprite(this.bounds, this.draw, {this.pivot = Offset.zero});

  Sprite.glow(double radius, Color color, {Color? core})
      : this(Rect.fromCircle(center: Offset.zero, radius: radius), (canvas) {
          canvas.drawCircle(
            Offset.zero,
            radius,
            Paint()
              ..shader = Gradient.radial(Offset.zero, radius, [
                core ?? color,
                color.withValues(alpha: 0.52),
                color.withValues(alpha: 0.20),
                color.withValues(alpha: 0.055),
                color.withValues(alpha: 0),
              ], const [
                0,
                0.12,
                0.36,
                0.66,
                1,
              ]),
          );
        });
}

/// Sprites side by side in one kept image, so that one draw call can place all of them.
class SpriteSheet {
  static const _space = 2.0;

  final Image image;
  final List<Rect> _places;
  final List<Offset> _pivots;

  SpriteSheet._(this.image, this._places, this._pivots);

  factory SpriteSheet(List<Sprite> sprites) {
    final places = <Rect>[];
    var left = _space;
    for (final sprite in sprites) {
      places.add(Rect.fromLTWH(left, _space, sprite.bounds.width.ceilToDouble(), sprite.bounds.height.ceilToDouble()));
      left = places.last.right + 2 * _space;
    }
    final height = places.fold(0.0, (height, place) => math.max(height, place.bottom));
    final image = keepPicture(Size(left, height + _space), (canvas) {
      for (final (index, sprite) in sprites.indexed) {
        canvas.save();
        canvas.translate(places[index].left - sprite.bounds.left, places[index].top - sprite.bounds.top);
        sprite.draw(canvas);
        canvas.restore();
      }
    });
    return SpriteSheet._(image, places, [for (final sprite in sprites) sprite.pivot - sprite.bounds.topLeft]);
  }

  void dispose() => image.dispose();
}

/// A fixed number of sprites of one sheet, drawn with one call. The lists are kept, so a picture makes no garbage.
class SpriteBatch {
  final SpriteSheet sheet;
  final Float32List _transforms;
  final Float32List _rects;
  final Int32List _colors;
  int _count = 0;

  SpriteBatch(this.sheet, int length)
      : _transforms = Float32List(length * 4),
        _rects = Float32List(length * 4),
        _colors = Int32List(length);

  void add(int sprite, double x, double y, {double scale = 1, double turn = 0, double alpha = 1}) {
    final at = _count * 4;
    final place = sheet._places[sprite];
    final pivot = sheet._pivots[sprite];
    final cos = scale * math.cos(turn);
    final sin = scale * math.sin(turn);
    _transforms[at] = cos;
    _transforms[at + 1] = sin;
    _transforms[at + 2] = x - cos * pivot.dx + sin * pivot.dy;
    _transforms[at + 3] = y - sin * pivot.dx - cos * pivot.dy;
    _rects[at] = place.left;
    _rects[at + 1] = place.top;
    _rects[at + 2] = place.right;
    _rects[at + 3] = place.bottom;
    _colors[_count] = ((alpha.clamp(0, 1) * 255).round() << 24) | 0xFFFFFF;
    _count++;
  }

  /// Draws the sprites that were added since the last picture. All of them must be there.
  void draw(Canvas canvas, Paint paint) {
    assert(_count == _colors.length);
    canvas.drawRawAtlas(sheet.image, _transforms, _rects, _colors, BlendMode.modulate, null, paint);
    _count = 0;
  }
}
