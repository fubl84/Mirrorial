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
