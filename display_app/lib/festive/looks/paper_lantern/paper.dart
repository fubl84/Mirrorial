import 'dart:ui';

/// Lays a piece of paper on what is there: a soft shadow under it, one flat colour, and a darker cut on the side away from the light.
void layPaper(Canvas canvas, Path path, Color color, {Color? shade, Offset shadeFrom = Offset.zero, double shadow = 2.5}) {
  canvas.drawPath(
    path.shift(Offset(0, shadow * 0.7)),
    Paint()
      ..color = const Color(0x88040817)
      ..maskFilter = MaskFilter.blur(BlurStyle.normal, shadow),
  );
  canvas.drawPath(path, Paint()..color = shade ?? color);
  if (shade != null) {
    canvas.save();
    canvas.clipPath(path);
    canvas.drawPath(path.shift(shadeFrom), Paint()..color = color);
    canvas.restore();
  }
}

/// The light from behind along the edge of a piece of paper, from [from] to [to].
void lightEdge(Canvas canvas, Path path, Offset from, Offset to, List<Color> colors, {double width = 1}) {
  canvas.save();
  canvas.clipPath(path);
  canvas.drawPath(
    path,
    Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2 * width
      ..shader = Gradient.linear(from, to, colors),
  );
  canvas.restore();
}
