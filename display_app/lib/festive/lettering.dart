import 'dart:math' as math;
import 'dart:ui';

import 'alphabet.dart';

/// Words in a round hand, as a pen writes them: thin on the way up, thick on the way down. The letters are drawn here,
/// because no font on the mirror is festive, and it downloads none.
class Lettering {
  /// The strokes in the order in which they are written, 100 high from the line to the top of a small letter.
  final Path path;

  /// The way of the pen, a point for every bit of ink.
  final List<Offset> pen;

  /// The places of the dots on the letters.
  final List<Offset> dots;

  Lettering._(this.path, this.pen, this.dots);

  factory Lettering(String text) {
    final writing = _Writing();
    for (final letter in text.split('')) {
      writing.add(letter);
    }
    final path = Path();
    final pen = <Offset>[];
    for (final stroke in writing.strokes) {
      final points = _alongCurves(stroke);
      _ink(path, points);
      pen.addAll(points);
    }
    return Lettering._(path, pen, writing.dots);
  }

  /// Whether the hand knows all letters of a text.
  static bool canWrite(String text) => text.split('').every((letter) => letter == ' ' || alphabet.containsKey(letter) || _plain.containsKey(letter));

  /// The letters with a mark: which letter it is without it, and which mark.
  static final _plain = <String, (String, String)>{
    for (final MapEntry(key: mark, value: letters) in marks.entries)
      for (var i = 0; i < letters.length; i += 2) letters[i]: (letters[i + 1], mark),
  };

  /// A single stroke of the same pen.
  static Path stroke(List<Offset> curves) {
    final path = Path();
    _ink(path, _alongCurves(curves));
    return path;
  }

  /// The way of the pen of one letter of the alphabet as it stands, without the slant, up as the positive direction.
  static List<List<Offset>> along(String curves) => [
        for (final stroke in (_Writing().._draw(curves.replaceAll(' | ', ' '), 0)).strokes)
          for (final points in [_alongCurves(stroke)]) [for (final point in points) Offset(point.dx + 0.3 * point.dy, -point.dy)],
      ];

  static List<Offset> _alongCurves(List<Offset> curves) {
    const steps = 24;
    return [
      _slanted(curves.first),
      for (var i = 0; i + 3 < curves.length; i += 3)
        for (var step = 1; step <= steps; step++) _slanted(_onCurve(curves, i, step / steps)),
    ];
  }

  static Offset _onCurve(List<Offset> curves, int i, double t) {
    final rest = 1 - t;
    return curves[i] * (rest * rest * rest) +
        curves[i + 1] * (3 * rest * rest * t) +
        curves[i + 2] * (3 * rest * t * t) +
        curves[i + 3] * (t * t * t);
  }

  /// The letters are written down upright, with up as the positive direction.
  static Offset _slanted(Offset at) => Offset(at.dx + 0.3 * at.dy, -at.dy);

  static void _ink(Path path, List<Offset> points) {
    const thin = 7.5, thick = 20.0;
    final last = points.length - 1;
    final way = [0.0];
    for (var i = 1; i <= last; i++) {
      way.add(way.last + (points[i] - points[i - 1]).distance);
    }
    Offset direction(int i) {
      final step = points[math.min(last, i + 1)] - points[math.max(0, i - 1)];
      return step.distance == 0 ? const Offset(1, 0) : step / step.distance;
    }

    final pressed = [
      for (var i = 0; i <= last; i++)
        if (math.max(0.0, direction(i).dy) case final down) thin + (thick - thin) * down * down * (3 - 2 * down),
    ];
    // The hand presses and lets go softly, and both ends of a stroke run out.
    double half(int i) {
      var sum = 0.0, weights = 0.0;
      for (var j = math.max(0, i - 14); j <= math.min(last, i + 14); j++) {
        final weight = math.exp(-math.pow((way[i] - way[j]) / 9, 2));
        sum += weight * pressed[j];
        weights += weight;
      }
      final toEnd = math.min(way[i], way[last] - way[i]);
      return sum / weights * math.min(1, 0.55 + 0.45 * toEnd / 14) / 2;
    }

    final left = <Offset>[], right = <Offset>[];
    for (var i = 0; i <= last; i++) {
      final ahead = direction(i), width = half(i);
      final side = Offset(ahead.dy, -ahead.dx) * width;
      left.add(points[i] + side);
      right.add(points[i] - side);
      if (i == 0 || i == last || _turns(points, i)) path.addOval(Rect.fromCircle(center: points[i], radius: width));
    }
    path.addPolygon([...left, ...right.reversed], true);
  }

  static bool _turns(List<Offset> points, int i) {
    final before = points[i] - points[i - 1], after = points[i + 1] - points[i];
    return before.dx * after.dx + before.dy * after.dy < 0.5 * before.distance * after.distance;
  }
}

/// Puts one letter after the other. A small letter begins where the pen left the last one.
class _Writing {
  final List<List<Offset>> strokes = [];
  final List<Offset> dots = [];
  double _left = 0;
  Offset? _pen;

  void add(String letter) {
    final (plain, mark) = Lettering._plain[letter] ?? (letter, null);
    final form = alphabet[plain];
    if (form == null) {
      _left += 64;
      _pen = null;
      return;
    }
    final (curves, wide) = form;
    final [main, ...extra] = curves.split(' | ');
    if (_pen == null && !main.startsWith('M')) strokes.add([Offset(_left - 16, 8)]);
    final first = strokes.length;
    _draw(mark == null ? main : main.replaceFirst(RegExp(r'^D \S+ \S+ '), ''), _left);
    final last = strokes.last;
    if (mark != null && mark.isNotEmpty) {
      final isCapital = plain != plain.toLowerCase();
      final around = [for (final stroke in strokes.skip(first)) ...stroke, if (first == strokes.length) ...last].where((point) => point.dx >= _left).map((point) => point.dx);
      final middle = plain == 'i' ? _left + 26 : (around.reduce(math.min) + around.reduce(math.max) - (wide == null ? 44 : 0)) / 2;
      _draw(markStrokes[mark]!, middle, isCapital && !'¸/'.contains(mark) ? 112 : 0);
    }
    for (final part in extra) {
      _draw(part, _left);
    }
    // The pen goes on from the main stroke, so what was drawn after it comes before it.
    if (strokes.last != last) strokes.add(strokes.removeAt(strokes.indexOf(last)));
    if (wide != null) {
      _left += wide;
      _pen = null;
      return;
    }
    _pen = last.last;
    _left = _pen!.dx;
  }

  void _draw(String curves, double left, [double up = 0]) {
    for (final part in curves.split(RegExp(' (?=[MCD])'))) {
      final numbers = part.substring(2).split(' ').map(double.parse).toList();
      final points = [for (var i = 0; i < numbers.length; i += 2) Offset(left + numbers[i], up + numbers[i + 1])];
      switch (part[0]) {
        case 'M':
          strokes.add([points.single]);
        case 'D':
          dots.add(Lettering._slanted(points.single));
        case _:
          strokes.last.addAll(points);
      }
    }
  }
}
