import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui';

/// Many small pictures from one sheet, drawn in one call. The buffers are kept, so a frame makes no garbage.
class SpriteBatch {
  final Float32List _transforms;
  final Float32List _rects;
  final Int32List _tints;
  final Paint _paint = Paint()..filterQuality = FilterQuality.low;
  int _count = 0;

  SpriteBatch(int capacity)
      : _transforms = Float32List(capacity * 4),
        _rects = Float32List(capacity * 4),
        _tints = Int32List(capacity);

  void clear() => _count = 0;

  /// Puts [sprite] on the sheet so that its point [anchor] (default: the middle) lies at [x], [y].
  void add(Rect sprite, double x, double y, {double scale = 1, double turn = 0, Offset? anchor, int rgb = 0xFFFFFF, double alpha = 1}) {
    final a = (alpha.clamp(0.0, 1.0) * 255).round();
    if (a == 0) return;
    final cosine = turn == 0 ? scale : scale * math.cos(turn);
    final sine = turn == 0 ? 0.0 : scale * math.sin(turn);
    final ax = anchor?.dx ?? sprite.width / 2;
    final ay = anchor?.dy ?? sprite.height / 2;
    final i = _count * 4;
    _transforms[i] = cosine;
    _transforms[i + 1] = sine;
    _transforms[i + 2] = x - cosine * ax + sine * ay;
    _transforms[i + 3] = y - sine * ax - cosine * ay;
    _rects[i] = sprite.left;
    _rects[i + 1] = sprite.top;
    _rects[i + 2] = sprite.right;
    _rects[i + 3] = sprite.bottom;
    _tints[_count] = (a << 24) | rgb;
    _count++;
  }

  /// Draws what was added since [clear], all of it as strong as [shown] says.
  void draw(Canvas canvas, Image sheet, {double shown = 1}) {
    if (_count == 0) return;
    canvas.drawRawAtlas(
      sheet,
      Float32List.sublistView(_transforms, 0, _count * 4),
      Float32List.sublistView(_rects, 0, _count * 4),
      Int32List.sublistView(_tints, 0, _count),
      BlendMode.modulate,
      null,
      _paint..color = Color.fromRGBO(0, 0, 0, shown),
    );
  }
}

/// A small drawing around the point 0, 0. [pivot] is the point by which it is placed and turned.
class Sprite {
  final Rect bounds;
  final Offset pivot;
  final void Function(Canvas canvas) draw;

  const Sprite(this.bounds, this.draw, {this.pivot = Offset.zero});

  /// The same drawing in another size.
  Sprite times(double scale) => Sprite(
        Rect.fromLTRB(bounds.left * scale, bounds.top * scale, bounds.right * scale, bounds.bottom * scale),
        (canvas) {
          canvas.scale(scale);
          draw(canvas);
        },
        pivot: pivot * scale,
      );
}

/// Sprites in rows on one kept picture, so that one call can draw all of them.
class SpriteSheet<Name extends Object> {
  /// The graphics chip of a small board takes pictures up to 2048 wide.
  static const _widest = 1024.0;
  static const _space = 2.0;

  final Image image;

  /// Pixels for one unit of the drawings.
  final double scale;

  final Map<Name, ({Rect place, Offset anchor})> _sprites;

  SpriteSheet._(this.image, this.scale, this._sprites);

  factory SpriteSheet(Map<Name, Sprite> sprites, {double scale = 1}) {
    final placed = <Name, ({Rect place, Offset anchor})>{};
    var (left, top, low, wide) = (_space, _space, 0.0, 0.0);
    for (final MapEntry(key: name, value: sprite) in sprites.entries) {
      final (width, height) = ((sprite.bounds.width * scale).ceilToDouble(), (sprite.bounds.height * scale).ceilToDouble());
      if (left + width > _widest) (left, top) = (_space, low + 2 * _space);
      placed[name] = (place: Rect.fromLTWH(left, top, width, height), anchor: (sprite.pivot - sprite.bounds.topLeft) * scale);
      left += width + 2 * _space;
      wide = math.max(wide, left);
      low = math.max(low, top + height);
    }
    final recorder = PictureRecorder();
    final canvas = Canvas(recorder);
    for (final MapEntry(key: name, value: (:place, anchor: _)) in placed.entries) {
      final sprite = sprites[name]!;
      canvas
        ..save()
        ..clipRect(place.inflate(_space / 2))
        ..translate(place.left, place.top)
        ..scale(scale)
        ..translate(-sprite.bounds.left, -sprite.bounds.top);
      sprite.draw(canvas);
      canvas.restore();
    }
    final picture = recorder.endRecording();
    final image = picture.toImageSync(wide.ceil(), (low + _space).ceil());
    picture.dispose();
    return SpriteSheet._(image, scale, placed);
  }

  /// Puts a sprite into a [batch] of this sheet, with its pivot at [x], [y].
  void add(SpriteBatch batch, Name name, double x, double y, {double scale = 1, double turn = 0, double alpha = 1, int rgb = 0xFFFFFF}) {
    final (:place, :anchor) = _sprites[name]!;
    batch.add(place, x, y, scale: scale, turn: turn, anchor: anchor, alpha: alpha, rgb: rgb);
  }

  void dispose() => image.dispose();
}
