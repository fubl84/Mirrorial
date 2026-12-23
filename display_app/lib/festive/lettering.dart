import 'dart:math' as math;
import 'dart:ui';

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

  /// A single stroke of the same pen.
  static Path stroke(List<Offset> curves) {
    final path = Path();
    _ink(path, _alongCurves(curves));
    return path;
  }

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
    final form = _letters[letter];
    if (form == null) {
      _left += 64;
      _pen = null;
      return;
    }
    final (curves, wide) = form;
    var pen = _pen;
    if (pen == null && !curves.startsWith('M')) strokes.add([pen = Offset(_left - 16, 8)]);
    final joined = strokes.lastOrNull;
    for (final part in curves.split(RegExp(' (?=[MCD])'))) {
      final numbers = part.substring(2).split(' ').map(double.parse).toList();
      final points = [for (var i = 0; i < numbers.length; i += 2) Offset(_left + numbers[i], numbers[i + 1])];
      switch (part[0]) {
        case 'M':
          strokes.add([points.single]);
        case 'D':
          dots.add(Lettering._slanted(points.single));
        case _:
          strokes.last.addAll(points);
      }
    }
    if (wide != null) {
      // A capital or a letter with a bar: the pen goes on from its main stroke, or begins anew.
      _left += wide;
      _pen = letter == 't' ? joined!.last : null;
      if (letter == 't') strokes.insert(strokes.length - 2, strokes.removeLast());
      return;
    }
    _pen = strokes.last.last;
    _left = _pen!.dx;
  }
}

/// Each letter as M (put the pen down), C (a curve with its two handles) and D (a dot), from its left end and the line. The
/// number is its width where the pen does not stop at the right end.
const _letters = <String, (String, double?)>{
  'F': (
    'M 88 200 C 84 150 80 90 70 50 C 62 14 44 -4 20 0 C 2 4 -4 24 10 34 '
        'M 6 166 C -6 196 18 222 52 212 C 92 200 124 194 170 224 M 40 110 C 70 122 100 104 132 118',
    128,
  ),
  'W': (
    'M -6 166 C -10 200 20 226 34 200 C 46 172 42 70 48 0 C 68 70 94 150 116 208 C 114 140 114 60 118 0 '
        'C 140 60 158 130 174 180 C 184 212 204 226 222 214 C 232 206 230 192 218 190',
    214,
  ),
  'M': (
    'M -16 22 C -22 2 4 -8 16 14 C 32 60 50 150 62 212 C 70 150 84 60 94 0 C 110 70 138 150 162 212 '
        'C 158 150 156 70 158 24 C 158 6 166 0 176 0 C 188 0 198 18 206 38',
    null,
  ),
  'C': ('M 116 172 C 126 198 108 222 80 220 C 34 216 6 160 6 100 C 6 40 34 0 76 0 C 104 0 124 18 136 40', null),
  'a': (
    'C 3 44 6 50 9 58 M 64 84 C 58 96 48 101 40 101 C 18 101 8 72 8 44 C 8 16 18 0 34 0 C 50 0 62 36 68 100 '
        'C 68 70 68 50 68 22 C 68 6 74 0 82 0 C 94 0 104 18 112 38',
    null,
  ),
  'c': ('C 3 44 6 50 9 58 M 58 80 C 56 94 48 101 38 101 C 18 101 8 74 8 46 C 8 16 22 0 42 0 C 58 0 72 18 82 38', null),
  'e': ('C 22 46 50 66 50 84 C 50 96 42 101 33 101 C 16 101 8 76 8 48 C 8 18 20 0 40 0 C 56 0 70 18 80 38', null),
  'h': (
    'C 14 90 54 180 54 218 C 54 244 34 244 30 210 C 27 180 27 60 27 0 C 27 40 44 100 66 100 C 80 100 80 86 80 72 '
        'C 80 50 80 40 80 22 C 80 6 86 0 94 0 C 106 0 116 18 124 38',
    null,
  ),
  'i': ('D 28 150 C 8 60 18 84 26 102 C 26 70 26 50 26 22 C 26 6 32 0 40 0 C 52 0 62 18 70 38', null),
  'm': (
    'C 8 62 14 100 26 100 C 36 100 36 86 36 72 C 36 50 36 20 36 0 C 36 40 50 100 70 100 C 84 100 84 86 84 72 '
        'C 84 50 84 20 84 0 C 84 40 98 100 118 100 C 132 100 132 86 132 72 C 132 50 132 40 132 22 C 132 6 138 0 146 0 C 158 0 168 18 176 38',
    null,
  ),
  'n': (
    'C 8 62 14 100 26 100 C 36 100 36 86 36 72 C 36 50 36 20 36 0 C 36 40 52 100 74 100 C 88 100 88 86 88 72 '
        'C 88 50 88 40 88 22 C 88 6 94 0 102 0 C 114 0 124 18 132 38',
    null,
  ),
  'o': (
    'C 3 44 6 50 9 58 M 42 100 C 20 100 8 72 8 46 C 8 18 20 0 38 0 C 58 0 72 26 72 56 C 72 84 60 100 42 100 C 46 82 66 74 92 88',
    null,
  ),
  'r': ('C 8 64 12 92 18 116 C 26 98 40 94 54 97 C 63 97 62 86 62 74 C 62 50 62 40 62 22 C 62 6 68 0 76 0 C 88 0 98 18 106 38', null),
  's': ('C 12 60 28 90 34 114 C 34 90 58 64 58 34 C 58 12 46 0 30 0 C 18 0 8 6 8 18 M 34 0 C 56 0 74 18 86 38', null),
  't': ('C 8 70 20 130 28 172 C 28 120 28 60 28 22 C 28 6 34 0 42 0 C 54 0 64 18 72 38 M -8 104 C 14 118 40 98 66 112', 72),
  'y': (
    'C 8 62 14 100 24 100 C 34 100 34 86 34 72 C 34 50 34 40 34 26 C 34 8 42 0 52 0 C 68 0 80 40 84 100 '
        'C 84 60 84 -10 84 -56 C 84 -94 66 -112 48 -112 C 32 -112 26 -98 32 -82 C 42 -56 92 -24 122 34',
    null,
  ),
};
