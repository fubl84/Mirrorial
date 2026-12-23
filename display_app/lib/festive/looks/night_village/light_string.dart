import 'dart:math' as math;
import 'dart:ui';

import '../../brush.dart';
import '../../sprites.dart';

/// Red and green lamps on a cable that hangs in soft bows over the full width.
///
/// The cable is a kept picture. The lamps are one batch: each hangs in its socket, swings a little and glows up and
/// down. Everything stays within the height it gets, at most [fullHeight], so that it never hangs into the words below.
class LightString {
  static const fullHeight = 46.0;
  static const _units = 50.0;

  Size? _size;
  double _pixelRatio = 1;
  Image? _cable;
  Image? _sheet;
  SpriteBatch? _batch;
  List<({Offset at, double lean, bool red, double phase})> _lamps = const [];
  final Paint _paint = Paint()..filterQuality = FilterQuality.low;

  void prepare(Size size, {double pixelRatio = 1}) {
    if (size.isEmpty || (_size == size && _pixelRatio == pixelRatio)) return;
    dispose();
    _size = size;
    _pixelRatio = pixelRatio;
    final u = _unit(size);
    final bows = _bows(size.width / u);
    _lamps = _hang(bows);
    _cable = keepPicture(Size(size.width, 26 * u), pixelRatio, (canvas) {
      canvas.scale(u);
      _paintCable(canvas, bows);
    });
    _sheet = _LampSheet.draw(u * pixelRatio);
    _batch = SpriteBatch(_lamps.length * 3);
  }

  static double _unit(Size size) => math.min(size.height, fullHeight) / _units;

  void paint(Canvas canvas, Size size, double seconds, {double shown = 1}) {
    if (size.isEmpty) return;
    prepare(size, pixelRatio: _pixelRatio);
    if (shown == 0) return;
    final u = _unit(size);
    drawKept(canvas, _cable!, _pixelRatio, _paint..color = Color.fromRGBO(0, 0, 0, shown));

    final batch = _batch!..clear();
    final sheetScale = u * _pixelRatio;
    final scale = 1 / _pixelRatio;
    final span = size.width / u;
    // A soft wave of light wanders along the string and comes back every 14 seconds.
    final crest = (seconds / 14 % 1) * (span + 500) - 250;
    for (var i = 0; i < _lamps.length; i++) {
      final lamp = _lamps[i];
      final power = _power(lamp.red, lamp.phase, seconds, lamp.at.dx - crest);
      final turn = lamp.lean + 0.05 * math.sin(seconds * 1.1 + lamp.phase + lamp.at.dx / 160);
      final x = lamp.at.dx * u, y = lamp.at.dy * u;
      const down = _LampSheet.bulbMiddle;
      final cx = x - math.sin(turn) * down * u, cy = y + math.cos(turn) * down * u;
      batch
        ..add(_LampSheet.at(_LampSheet.glow, sheetScale), cx, cy,
            scale: scale * (0.9 + 0.25 * power), rgb: lamp.red ? 0xFF4A38 : 0x35D873, alpha: 0.12 + 0.66 * power)
        ..add(_LampSheet.at(lamp.red ? _LampSheet.redOff : _LampSheet.greenOff, sheetScale), x, y,
            scale: scale, turn: turn, anchor: _LampSheet.neck * sheetScale)
        ..add(_LampSheet.at(lamp.red ? _LampSheet.redOn : _LampSheet.greenOn, sheetScale), x, y,
            scale: scale, turn: turn, anchor: _LampSheet.neck * sheetScale, alpha: power);
    }
    batch.draw(canvas, _sheet!, shown: shown);
  }

  /// Red and green take turns in slow breaths. No lamp ever goes out.
  static double _power(bool red, double phase, double seconds, double fromCrest) {
    final breath = math.sin(seconds * 2 * math.pi / 7 + (red ? 0 : math.pi) + phase * 0.12);
    final flicker = 0.05 * math.sin(seconds * 2.3 + phase * 5);
    return (0.62 + 0.26 * breath + flicker + 0.30 * bell(fromCrest, 90)).clamp(0.25, 1.0);
  }

  void dispose() {
    _cable?.dispose();
    _sheet?.dispose();
    _cable = null;
    _sheet = null;
    _batch = null;
    _size = null;
  }

  /// The bows between the hooks. No two are quite alike.
  static List<({double from, double to, double sag})> _bows(double width) {
    final count = math.max(1, (width / 262).round());
    final dice = math.Random(12);
    final cuts = [for (var i = 0; i <= count; i++) width * i / count + (i == 0 || i == count ? 0 : (dice.nextDouble() - 0.5) * 44)];
    return [for (var i = 0; i < count; i++) (from: cuts[i], to: cuts[i + 1], sag: 12.5 + dice.nextDouble() * 4)];
  }

  static const _hook = 5.0;

  static Offset _on(({double from, double to, double sag}) bow, double t) =>
      Offset(mix(bow.from, bow.to, t), _hook + bow.sag * 4 * t * (1 - t));

  static List<({Offset at, double lean, bool red, double phase})> _hang(List<({double from, double to, double sag})> bows) {
    final dice = math.Random(5);
    final lamps = <({Offset at, double lean, bool red, double phase})>[];
    for (final bow in bows) {
      final count = math.max(2, ((bow.to - bow.from) / 45).round());
      for (var i = 0; i < count; i++) {
        final t = (i + 0.5) / count + (dice.nextDouble() - 0.5) * 0.02;
        lamps.add((
          at: _on(bow, t),
          lean: (0.5 - t) * -0.22 + (dice.nextDouble() - 0.5) * 0.16,
          red: lamps.length.isEven,
          phase: dice.nextDouble() * 2 * math.pi
        ));
      }
    }
    return lamps;
  }

  static void _paintCable(Canvas canvas, List<({double from, double to, double sag})> bows) {
    Paint pen(double width, Color colour) => Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = width
      ..strokeCap = StrokeCap.round
      ..color = colour;
    for (final bow in bows) {
      // Two strands, twisted around each other.
      final steps = ((bow.to - bow.from) / 3).round();
      List<Offset> strand(double phase) =>
          [for (var i = 0; i <= steps; i++) _on(bow, i / steps) + Offset(0, 0.9 * math.sin(i * 1.05 + phase))];
      canvas
        ..drawPath(strokeThrough(strand(math.pi)), pen(1.7, const Color(0xFF173A2B)))
        ..drawPath(strokeThrough(strand(0)), pen(1.6, const Color(0xFF2F6A4C)))
        ..drawPath(strokeThrough([for (final p in strand(0)) p - const Offset(0, 0.45)]), pen(0.5, const Color(0xFF7FB894).fade(0.7)));
    }
    for (final bow in bows.skip(1)) {
      final at = Offset(bow.from, _hook);
      canvas
        ..drawLine(at - const Offset(0, 5), at, pen(1.6, const Color(0xFF8A6A3A)))
        ..drawCircle(
            at,
            2.7,
            Paint()
              ..shader = Gradient.radial(
                  at - const Offset(0.8, 0.9), 3.4, const [Color(0xFFFFE3A6), Color(0xFFB98A45), Color(0xFF5B3F1D)], const [0, 0.5, 1]));
    }
  }
}

/// The lamps, drawn once in the size in which they are shown.
abstract final class _LampSheet {
  static const redOff = Rect.fromLTWH(0, 0, 20, 36);
  static const redOn = Rect.fromLTWH(20, 0, 20, 36);
  static const greenOff = Rect.fromLTWH(40, 0, 20, 36);
  static const greenOn = Rect.fromLTWH(60, 0, 20, 36);
  static const glow = Rect.fromLTWH(80, 0, 64, 64);

  /// The point of a lamp that sits on the cable.
  static const neck = Offset(10, 3);
  static const bulbMiddle = 18.0;

  static Rect at(Rect r, double scale) => Rect.fromLTRB(r.left * scale, r.top * scale, r.right * scale, r.bottom * scale);

  static Image draw(double scale) => keepPicture(const Size(144, 64), scale, (canvas) {
        _lamp(canvas, redOff.topLeft, const Color(0xFF7E1420), const Color(0xFF3A0810), socket: true);
        _lamp(canvas, greenOff.topLeft, const Color(0xFF11613A), const Color(0xFF062C1C), socket: true);
        _lamp(canvas, redOn.topLeft, const Color(0xFFFF3A30), const Color(0xFFC4121E), core: const Color(0xFFFFE0B8));
        _lamp(canvas, greenOn.topLeft, const Color(0xFF2BD069), const Color(0xFF0B8E44), core: const Color(0xFFF0FFD0));
        drawLight(canvas, glow.center, 32, const Color(0xFFFFFFFF), blend: BlendMode.srcOver);
      });

  static void _lamp(Canvas canvas, Offset origin, Color glass, Color edge, {bool socket = false, Color? core}) {
    canvas
      ..save()
      ..translate(origin.dx + 10, origin.dy);
    final bulb = Path()
      ..moveTo(-3.6, 10)
      ..cubicTo(-8.2, 14.5, -7.2, 22, -3.2, 27.4)
      ..cubicTo(-1.6, 29.8, 1.6, 29.8, 3.2, 27.4)
      ..cubicTo(7.2, 22, 8.2, 14.5, 3.6, 10)
      ..close();
    canvas.drawPath(
        bulb,
        Paint()
          ..shader =
              Gradient.radial(const Offset(-0.6, 17), 12.5, [glass.to(const Color(0xFFFFFFFF), 0.08), glass, edge], const [0, 0.45, 1]));
    if (core != null) {
      canvas.drawOval(
        const Rect.fromLTRB(-4.4, 11, 4.4, 26),
        Paint()..shader = lightPool(const Offset(0, 18), 7.8, core, squash: 1.0),
      );
    }
    // The window of the room in the glass.
    canvas.drawPath(
      strokeThrough(const [Offset(-4.2, 14), Offset(-4.9, 17.6), Offset(-3.9, 21.6)]),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.3
        ..strokeCap = StrokeCap.round
        ..color = const Color(0xFFFFFFFF).fade(core == null ? 0.35 : 0.75),
    );
    if (socket) {
      canvas
        ..drawRRect(
          RRect.fromLTRBR(-3.9, 1.6, 3.9, 10.8, const Radius.circular(1.6)),
          Paint()
            ..shader = Gradient.linear(const Offset(-4, 0), const Offset(4, 0),
                const [Color(0xFF122E23), Color(0xFF3E7D5C), Color(0xFF173A2B)], const [0, 0.35, 1]),
        )
        ..drawRect(
            const Rect.fromLTRB(-4.3, 8.6, 4.3, 10.4),
            Paint()
              ..shader = Gradient.linear(const Offset(-4, 0), const Offset(4, 0),
                  const [Color(0xFF6B4E24), Color(0xFFF0CF8A), Color(0xFF6B4E24)], const [0, 0.35, 1]))
        ..drawLine(
            const Offset(-3.4, 5.2),
            const Offset(3.4, 5.2),
            Paint()
              ..color = const Color(0xFF0C2018).fade(0.7)
              ..strokeWidth = 0.7);
    }
    canvas.restore();
  }
}
