import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/painting.dart';

/// Draws a kept picture in thin strips with one call, each as strong as it is told. So a picture can come from one side
/// without a layer.
class Strips {
  static const _thick = 4;

  final ui.Image picture;

  /// Vertical: the strips lie on top of each other. Horizontal: they stand side by side.
  final Axis axis;

  /// Pixels of the picture for one pixel of the canvas.
  final double pixelRatio;

  final Float32List _transforms;
  final Float32List _rects;
  final Int32List _colors;
  final Paint _paint = Paint()..filterQuality = FilterQuality.low;

  /// [ink] tells for a strip that stands upright from where to where something is drawn on it: nothing else is touched then.
  factory Strips(ui.Image picture, Axis axis, {double pixelRatio = 1, ({double top, double bottom}) Function(double from, double to)? ink}) {
    final length = ((axis == Axis.vertical ? picture.height : picture.width) / _thick).ceil();
    final strips = Strips._(picture, axis, pixelRatio, Float32List(4 * length), Float32List(4 * length), Int32List(length));
    for (var i = 0; i < length; i++) {
      final (from, to) = (i * _thick, (i + 1) * _thick);
      final place = axis == Axis.vertical
          ? Rect.fromLTRB(0, from.toDouble(), picture.width.toDouble(), to.clamp(0, picture.height).toDouble())
          : switch (ink?.call(from / pixelRatio, to / pixelRatio)) {
              null => Rect.fromLTRB(from.toDouble(), 0, to.clamp(0, picture.width).toDouble(), picture.height.toDouble()),
              (:final top, :final bottom) => Rect.fromLTRB(from.toDouble(), (top * pixelRatio).floorToDouble().clamp(0, picture.height - 1), to.clamp(0, picture.width).toDouble(), (bottom * pixelRatio).ceilToDouble().clamp(1, picture.height.toDouble())),
            };
      strips._rects.setAll(4 * i, [place.left, place.top, place.right, place.bottom]);
      strips._transforms.setAll(4 * i, [1 / pixelRatio, 0, place.left / pixelRatio, place.top / pixelRatio]);
    }
    return strips;
  }

  Strips._(this.picture, this.axis, this.pixelRatio, this._transforms, this._rects, this._colors);

  /// [level] gets the middle of a strip on the canvas.
  void draw(Canvas canvas, double Function(double at) level, {double shown = 1, BlendMode blend = BlendMode.srcOver}) {
    for (var i = 0; i < _colors.length; i++) {
      final strength = level((i + 0.5) * _thick / pixelRatio).clamp(0.0, 1.0);
      _colors[i] = ((strength * 255).round() << 24) | 0xFFFFFF;
    }
    _paint
      ..color = Color.fromRGBO(0, 0, 0, shown)
      ..blendMode = blend;
    canvas.drawRawAtlas(picture, _transforms, _rects, _colors, BlendMode.modulate, null, _paint);
  }
}
