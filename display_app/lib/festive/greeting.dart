import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui';

import 'package:flutter/painting.dart' show Axis, FontWeight, TextPainter, TextSpan, TextStyle;

import 'lettering.dart';
import 'strips.dart';

/// The colours of the greeting: from the top of the letters to the line, below their edge, and of the light around them.
typedef Ink = ({List<Color> gold, Color edge, Color glow});

const candleGold = (gold: [Color(0xFFFFF6DC), Color(0xFFFFD07A), Color(0xFFE79A45)], edge: Color(0xFF7A4212), glow: Color(0xFFFFA53C));

/// A greeting in gold, written by a point of light. When it is written, a soft light goes over it again and again.
///
/// The words are drawn once and kept. A picture is one call for each line, and one for a point of light.
class Greeting {
  /// The width of its place for a height of 1.
  static const form = 5.2;

  final Ink ink;

  Greeting(this.ink);

  (Size, String, String?, String?)? _drawn;
  double _unit = 1;
  Offset _origin = Offset.zero;
  List<_Written> _parts = const [];
  List<Offset> _stars = const [];
  Image? _glint;
  final Paint _shine = Paint()
    ..filterQuality = FilterQuality.low
    ..blendMode = BlendMode.plus;

  /// Draws [text] in the middle of its place, in as many lines as it has. Between the flourishes below it is the number [crest],
  /// or a star when that is empty. Without it a single line is written together with its ornament.
  /// [font] is for a line in letters that the festive hand does not know.
  void paint(Canvas canvas, Size size, double seconds, String text, {String? crest, String? font, double shown = 1, double written = 1}) {
    if (size.isEmpty) return;
    if (_drawn != (size, text, crest, font)) _draw(size, text, crest, font);
    if (shown == 0 || written == 0) return;

    const soft = 60.0; // pixels behind the pen in which the ink begins to shine
    const pen = 0.95; // of the time. Then the last letters come to their full light.
    for (final part in _parts) {
      final time = ((written - part.from) / (part.to - part.from)).clamp(0.0, 1.0);
      if (time == 0) break;
      final now = (math.min(1.0, time / pen) * (part.reached.length - 1)).round();
      final reached = _origin.dx + part.reached[now] * _unit + 2 * soft * math.max(0.0, time - pen) / (1 - pen);
      canvas
        ..save()
        ..translate(part.at.dx, part.at.dy);
      part.words!.draw(
        canvas,
        (x) {
          final wave = math.sin(2 * math.pi * (seconds / 9 - (part.at.dx + x) / (1.6 * size.width)));
          return ((reached - part.at.dx - x) / soft).clamp(0.0, 1.0) * (0.91 + 0.09 * wave);
        },
        shown: shown,
      );
      canvas.restore();
      if (time < 1) {
        final out = math.min(1.0, (1 - time) / (1 - pen));
        _light(canvas, part.pen[now], 0.9 + 0.1 * math.sin(seconds * 40), seconds, shown * out);
      }
      // One star after the other twinkles.
      for (final i in part.stars) {
        final beat = math.sin(2 * math.pi * (seconds / 7 + i / _stars.length));
        if (beat > 0.6 && _origin.dx + _stars[i].dx * _unit < reached) _light(canvas, _stars[i], 0.62, 0.2 * seconds, shown * (beat - 0.6) * 2);
      }
    }
  }

  /// A point of light at a place of the letters.
  void _light(Canvas canvas, Offset at, double scale, double turn, double strength) {
    final glint = _glint!;
    final width = glint.width * scale;
    canvas
      ..save()
      ..translate(_origin.dx + at.dx * _unit, _origin.dy + at.dy * _unit)
      ..rotate(0.12 * math.sin(turn));
    canvas.drawImageRect(
      glint,
      Offset.zero & Size(glint.width.toDouble(), glint.height.toDouble()),
      Rect.fromCenter(center: Offset.zero, width: width, height: width),
      _shine..color = Color.fromRGBO(0, 0, 0, strength.clamp(0.0, 1.0)),
    );
    canvas.restore();
  }

  static const _margin = 36.0; // for the glow

  static double _unitIn(Size size, Rect whole) => math.min(size.width / (whole.width + 2 * _margin), size.height / (whole.height + 2 * _margin));

  /// What the words cover in a place of this [size], in narrow columns, and how large they are there: a small letter is 100
  /// times [unit] high.
  static ({List<Rect> covers, double unit}) measure(Size size, String text, {String? crest, String? font}) {
    final layout = _Layout(text, crest, font), whole = layout.whole, unit = _unitIn(size, whole);
    final origin = size.center(Offset.zero) - whole.center * unit;
    for (final part in layout.parts) {
      part.dispose();
    }
    return (
      covers: [
        for (final part in layout.parts)
          for (final column in part.columns) Rect.fromLTRB(origin.dx + column.left * unit, origin.dy + column.top * unit, origin.dx + column.right * unit, origin.dy + column.bottom * unit),
      ],
      unit: unit,
    );
  }

  void _draw(Size size, String text, String? crest, String? font) {
    dispose();
    _drawn = (size, text, crest, font);
    final layout = _Layout(text, crest, font), whole = layout.whole;
    _unit = _unitIn(size, whole);
    _origin = size.center(Offset.zero) - whole.center * _unit;
    _parts = layout.parts;
    _stars = layout.stars;
    for (final part in _parts) {
      final bounds = part.bounds.inflate(_margin);
      final place = Rect.fromLTRB((_origin.dx + bounds.left * _unit).floorToDouble(), (_origin.dy + bounds.top * _unit).floorToDouble(), (_origin.dx + bounds.right * _unit).ceilToDouble(),
          (_origin.dy + bounds.bottom * _unit).ceilToDouble());
      part.at = place.topLeft;
      part.words = Strips(
        _keep(place.size, (canvas) {
          canvas
            ..translate(_origin.dx - place.left, _origin.dy - place.top)
            ..scale(_unit);
          for (final (width, strength) in const [(26.0, 0.30), (9.0, 0.38)]) {
            part.drawWith(
              canvas,
              Paint()
                ..color = ink.glow.withValues(alpha: strength)
                ..maskFilter = MaskFilter.blur(BlurStyle.normal, width),
            );
          }
          canvas
            ..save()
            ..translate(2.2, 3);
          part.drawWith(canvas, Paint()..color = ink.edge);
          canvas.restore();
          part.drawWith(canvas, Paint()..shader = Gradient.linear(Offset(0, part.top), Offset(0, part.low), ink.gold, const [0, 0.55, 1]));
        }),
        Axis.horizontal,
        ink: part.inkIn(_unit, _origin - part.at),
      );
    }
    _glint = _keep(const Size(72, 72), (canvas) {
      const middle = Offset(36, 36);
      canvas.drawCircle(
        middle,
        30,
        Paint()
          ..shader = Gradient.radial(
            middle,
            30,
            [const Color(0xFFFFF4D8), ink.glow.withValues(alpha: 0.5), ink.glow.withValues(alpha: 0.12), ink.glow.withValues(alpha: 0)],
            const [0, 0.2, 0.55, 1],
          ),
      );
      final star = Path();
      _addStar(star, middle, 35, waist: 0.05);
      canvas.drawPath(star, Paint()..shader = Gradient.radial(middle, 35, [const Color(0xFFFFF4D8), ink.gold[1].withValues(alpha: 0.6), ink.glow.withValues(alpha: 0)], const [0, 0.3, 1]));
    });
  }

  /// A star of four points.
  static void _addStar(Path path, Offset at, double radius, {double waist = 0.2}) {
    path.moveTo(at.dx, at.dy - radius);
    for (var i = 0; i < 4; i++) {
      final between = -math.pi / 4 + i * math.pi / 2, to = i * math.pi / 2;
      final inner = at + Offset(math.cos(between), math.sin(between)) * (radius * waist);
      final point = at + Offset(math.cos(to), math.sin(to)) * radius;
      path.quadraticBezierTo(inner.dx, inner.dy, point.dx, point.dy);
    }
    path.close();
  }

  static Image _keep(Size size, void Function(Canvas canvas) paint) {
    final recorder = PictureRecorder();
    paint(Canvas(recorder));
    final picture = recorder.endRecording();
    final image = picture.toImageSync(size.width.ceil(), size.height.ceil());
    picture.dispose();
    return image;
  }

  void dispose() {
    for (final part in _parts) {
      part.dispose();
    }
    _glint?.dispose();
    _parts = const [];
    _glint = null;
    _drawn = null;
  }
}

/// What is written in one go: a line, or the ornament below the last one. All of it in units, 100 for a small letter.
class _Written {
  final Path path;
  final List<Offset> pen;
  late final List<double> reached = _furthest(pen); // how far to the right the pen has been

  /// From where to where the gold goes over from bright to dark.
  final double top, low;

  /// The numbers of the stars in it.
  final List<int> stars;

  /// A name in letters that the hand does not know, in the font of the mirror.
  final TextPainter? printed;

  /// What it covers, and its share of the time.
  final Rect bounds;
  double from = 0, to = 1;

  Strips? words;
  Offset at = Offset.zero; // of the picture

  _Written(this.path, this.pen, {required this.top, required this.low, required this.stars, this.printed, required this.bounds});

  void drawWith(Canvas canvas, Paint paint) {
    canvas.drawPath(path, paint);
    if (printed?.text case TextSpan(:final text, :final style)) {
      TextPainter(text: TextSpan(text: text, style: style!.copyWith(foreground: paint)), textDirection: TextDirection.ltr)
        ..layout()
        ..paint(canvas, bounds.topLeft)
        ..dispose();
    }
  }

  /// The ink in columns, each from its highest to its lowest point.
  Iterable<Rect> get columns {
    if (printed != null) return [bounds];
    const wide = 60.0, thick = 12.0;
    final edges = <int, Rect>{};
    for (final metric in path.computeMetrics()) {
      for (var way = 0.0; way < metric.length; way += 8) {
        final at = metric.getTangentForOffset(way)!.position;
        final point = Rect.fromCircle(center: at, radius: thick);
        edges.update((at.dx / wide).floor(), point.expandToInclude, ifAbsent: () => point);
      }
    }
    return edges.values;
  }

  /// How high the ink with its glow reaches in a strip of the picture.
  ({double top, double bottom}) Function(double from, double to) inkIn(double unit, Offset origin) {
    final all = [for (final column in columns) column.inflate(Greeting._margin)];
    return (from, to) {
      final here = [for (final column in all) if (origin.dx + column.left * unit < to && origin.dx + column.right * unit > from) column];
      if (here.isEmpty) return (top: 0, bottom: 1);
      return (top: origin.dy + here.map((column) => column.top).reduce(math.min) * unit, bottom: origin.dy + here.map((column) => column.bottom).reduce(math.max) * unit);
    };
  }

  void dispose() {
    words?.picture.dispose();
    printed?.dispose();
  }

  static List<double> _furthest(List<Offset> pen) {
    var furthest = double.negativeInfinity;
    return [for (final point in pen) furthest = math.max(furthest, point.dx)];
  }
}

/// Where the lines, the ornament and the stars are, in units.
class _Layout {
  final List<_Written> parts = [];
  final List<Offset> stars = [];

  Rect get whole => parts.map((part) => part.bounds).reduce((a, b) => a.expandToInclude(b));

  /// The first of several lines is smaller: the name is what counts.
  static const _small = 0.6;

  _Layout(String text, String? crest, String? font) {
    final texts = text.split('\n');
    if (texts.length == 1 && crest == null && Lettering.canWrite(text)) {
      _addSingle(Lettering(text));
      return;
    }
    for (final (i, text) in texts.indexed) {
      _addLine(text, texts.length > 1 && i == 0 ? _small : 1, font);
    }
    _addOrnament(crest);
    var all = 0, done = 0;
    for (final part in parts) {
      all += part.pen.length;
    }
    for (final part in parts) {
      part.from = done / all;
      part.to = (done += part.pen.length) / all;
    }
  }

  void _addStar(Path path, Offset at, double radius) {
    stars.add(at);
    Greeting._addStar(path, at, radius);
  }

  /// One line with its ornament. It hangs below the line, beside a letter that reaches down there.
  void _addSingle(Lettering letters) {
    final bounds = letters.path.getBounds();
    final low = [for (final point in letters.pen) if (point.dy > 40) point.dx];
    final middle = Offset(low.isEmpty ? bounds.center.dx : (low.reduce(math.max) + 60 + bounds.right) / 2, 62);
    final path = Path()..addPath(letters.path, Offset.zero);
    final (ornament, _) = _flourishes(middle, 0);
    path.addPath(ornament, Offset.zero);
    for (final dot in letters.dots) {
      _addStar(path, dot, 22);
    }
    _addStar(path, middle, 26);
    parts.add(_Written(path, letters.pen, top: bounds.top, low: 40, stars: [for (var i = 0; i < stars.length; i++) i], bounds: bounds.expandToInclude(ornament.getBounds())));
  }

  /// A line in the middle below the one before it, as near as the letters allow.
  void _addLine(String text, double scale, String? font) {
    final above = parts.lastOrNull;
    double baseBelow(List<Offset> pen) => above == null ? 0 : _depth(above.pen, pen) + 44;
    if (!Lettering.canWrite(text)) {
      final printed = TextPainter(text: TextSpan(text: text, style: TextStyle(fontFamily: font, fontSize: 200 * scale, fontWeight: FontWeight.w500, height: 1)), textDirection: TextDirection.ltr)..layout();
      final high = printed.computeDistanceToActualBaseline(TextBaseline.alphabetic), left = -printed.width / 2;
      List<Offset> line(double y) => [for (var x = left; x <= -left; x += 4) Offset(x, y)];
      final base = baseBelow(line(-150 * scale));
      parts.add(_Written(Path(), line(base), top: base - high, low: base + 40 * scale, stars: const [], printed: printed, bounds: Offset(left, base - high) & printed.size));
      return;
    }
    final letters = Lettering(text), bounds = letters.path.getBounds();
    final left = -bounds.center.dx * scale;
    final base = baseBelow([for (final point in letters.pen) point * scale + Offset(left, 0)]);
    Offset place(Offset at) => at * scale + Offset(left, base);
    final path = letters.path.transform(Float64List.fromList([scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, 1, 0, left, base, 0, 1]));
    final first = stars.length;
    for (final dot in letters.dots) {
      _addStar(path, place(dot), 22 * scale);
    }
    parts.add(_Written(path, [for (final point in letters.pen) place(point)],
        top: base + bounds.top * scale, low: base + 40 * scale, stars: [for (var i = first; i < stars.length; i++) i], bounds: path.getBounds()));
  }

  /// A star between two flourishes, or the [crest] in its place.
  void _addOrnament(String? crest) {
    final line = parts.last, number = crest == null || crest.isEmpty ? null : Lettering(crest);
    const scale = 0.86;
    final digits = number?.path.getBounds();
    final half = digits == null ? 0.0 : digits.width * scale / 2 - 8;
    final high = digits == null ? 26.0 : digits.height * scale / 2;
    // It goes a little to the side when a letter would push it far down.
    ({double x, double below})? best;
    double cost(({double x, double below}) at) => at.below + 0.35 * at.x.abs();
    for (var x = -160.0; x <= 160; x += 40) {
      final outline = [for (var i = -10; i <= 10; i++) Offset(x + i * (half + 270) / 10, -(i.abs() * (half + 270) / 10 < half + 24 ? high : 28.0))];
      final at = (x: x, below: math.max(74.0, _depth(line.pen, outline) + (number == null ? 30 : 38)));
      if (best == null || cost(at) < cost(best)) best = at;
    }
    final middle = Offset(best!.x, best.below);
    final (path, pen) = _flourishes(middle, half);
    final first = stars.length;
    if (number == null) {
      _addStar(path, middle, 26);
    } else {
      final to = middle - digits!.center * scale;
      path.addPath(number.path.transform(Float64List.fromList([scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, 1, 0, to.dx, to.dy, 0, 1])), Offset.zero);
    }
    parts.add(_Written(path, pen, top: middle.dy - high - 20, low: middle.dy + high + 10, stars: [for (var i = first; i < stars.length; i++) i], bounds: path.getBounds()));
  }

  /// Two flourishes that begin [half] to the left and to the right of the middle, and the way of a pen along them.
  static (Path, List<Offset>) _flourishes(Offset middle, double half) {
    final path = Path();
    for (final side in const [-1.0, 1.0]) {
      Offset at(double x, double y) => Offset(middle.dx + side * (x + half) - 0.3 * -(middle.dy + y), -(middle.dy + y));
      path.addPath(Lettering.stroke([at(34, 0), at(90, -26), at(150, 26), at(230, 0), at(262, -10), at(268, -30), at(246, -26)]), Offset.zero);
    }
    final reach = half + 268;
    return (path, [for (var x = -reach; x <= reach; x += 4) middle + Offset(x, 0)]);
  }

  /// How far a line has to go down so that no letter of it touches the one above it.
  static double _depth(List<Offset> above, List<Offset> below) {
    const step = 30.0;
    Map<int, double> outline(List<Offset> points, double Function(double, double) outer) {
      final edge = <int, double>{};
      for (final point in points) {
        edge.update((point.dx / step).floor(), (y) => outer(y, point.dy), ifAbsent: () => point.dy);
      }
      return edge;
    }

    final low = outline(above, math.max), high = outline(below, math.min);
    var depth = 0.0;
    for (final MapEntry(key: at, value: y) in high.entries) {
      for (final near in [at - 1, at, at + 1]) {
        if (low[near] case final lowest?) depth = math.max(depth, lowest - y);
      }
    }
    return depth;
  }
}
