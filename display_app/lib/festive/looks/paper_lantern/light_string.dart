import 'dart:math' as math;
import 'dart:ui';

import 'palette.dart';
import 'sprites.dart';

/// Red and green paper lamps on a cable that hangs in even bows over the full width.
///
/// The lamps fill the height it gets, up to 70 pixels. Below that is only their light.
class LightString {
  static const _designHeight = 56.0;
  static const _bow = 270.0;
  static const _lampsPerBow = 6;
  static const _hook = 5.0;
  static const _sag = 17.0;

  static const _redPaper = 0, _greenPaper = 1, _redLight = 2, _greenLight = 3, _redGlow = 4, _greenGlow = 5;

  Size? _size;
  double _unit = 1;
  Image? _cable;
  SpriteSheet? _sheet;
  late SpriteBatch _papers;
  late SpriteBatch _lights;
  List<_Lamp> _lamps = const [];

  final _keep = Paint()..filterQuality = FilterQuality.low;
  final _shine = Paint()
    ..filterQuality = FilterQuality.low
    ..blendMode = BlendMode.plus;

  void paint(Canvas canvas, Size size, double seconds, {double shown = 1}) {
    if (size.isEmpty) {
      return;
    }
    if (size != _size) {
      _prepare(size);
    }
    if (shown == 0) {
      return;
    }
    _keep.color = _shine.color = Color.fromRGBO(0, 0, 0, shown);
    for (final lamp in _lamps) {
      final turn = lamp.lean + 0.045 * math.sin(2 * math.pi * (seconds / 5.3 - lamp.at.dx / (900 * _unit)) + lamp.own);
      final level = _level(lamp, seconds);
      _papers.add(lamp.isRed ? _redPaper : _greenPaper, lamp.at.dx, lamp.at.dy, turn: turn);
      _lights.add(lamp.isRed ? _redLight : _greenLight, lamp.at.dx, lamp.at.dy, turn: turn, alpha: level);
      final middle = lamp.at + Offset(-math.sin(turn), math.cos(turn)) * (19 * _unit);
      _lights.add(lamp.isRed ? _redGlow : _greenGlow, middle.dx, middle.dy, scale: 0.8 + 0.2 * level, alpha: 0.9 * level);
    }
    canvas.drawImage(_cable!, Offset.zero, _keep);
    _papers.draw(canvas, _keep);
    _lights.draw(canvas, _shine);
  }

  /// A slow wave of light runs along the string, red and green take turns, and each lamp breathes a little by itself.
  double _level(_Lamp lamp, double seconds) {
    final wave = math.sin(2 * math.pi * (seconds / 8 - lamp.at.dx / (620 * _unit)));
    final turns = math.sin(2 * math.pi * seconds / 11) * (lamp.isRed ? 1 : -1);
    final own = math.sin(2 * math.pi * seconds / lamp.period + lamp.own);
    return 0.66 + 0.19 * wave + 0.09 * turns + 0.06 * own;
  }

  void _prepare(Size size) {
    dispose();
    _size = size;
    _unit = math.min(size.height / _designHeight, 1.25);
    final u = _unit;
    final bows = math.max(1, (size.width / (_bow * u) / 2).round()) * 2;
    final bow = size.width / bows;
    final lampsPerBow = math.max(2, (bow / (_bow * u) * _lampsPerBow).round());
    final random = math.Random(24);
    final sags = [for (var index = 0; index < bows; index++) _sag * u * (0.9 + 0.2 * random.nextDouble())];
    Offset onCable(double x) {
      final index = (x / bow).floor().clamp(0, bows - 1);
      final across = 2 * (x / bow - index) - 1;
      return Offset(x, _hook * u + sags[index] * (1 - across * across));
    }

    _lamps = [
      for (var index = 0; index < bows * lampsPerBow; index++)
        _Lamp(
          at: onCable((index + 0.5) * bow / lampsPerBow),
          isRed: index.isEven,
          lean: (random.nextDouble() - 0.5) * 0.16,
          own: random.nextDouble() * 2 * math.pi,
          period: 3 + 2 * random.nextDouble(),
        ),
    ];
    _cable = keepPicture(size, (canvas) => _paintCable(canvas, size, bows, onCable));
    _sheet = SpriteSheet([
      _lampSprite(u, (canvas) => _paintLampPaper(canvas, Palette.redPaper, Palette.redDeep)),
      _lampSprite(u, (canvas) => _paintLampPaper(canvas, Palette.greenPaper, Palette.greenDeep)),
      _lampSprite(u, (canvas) => _paintLampLight(canvas, Palette.red, const Color(0xFFFFC9A0))),
      _lampSprite(u, (canvas) => _paintLampLight(canvas, Palette.green, const Color(0xFFD6FFC0))),
      Sprite.glow(36 * u, Palette.red),
      Sprite.glow(36 * u, Palette.green),
    ]);
    _papers = SpriteBatch(_sheet!, _lamps.length);
    _lights = SpriteBatch(_sheet!, 2 * _lamps.length);
  }

  void _paintCable(Canvas canvas, Size size, int bows, Offset Function(double x) onCable) {
    final u = _unit;
    final cable = Path()..moveTo(-2, onCable(0).dy);
    for (var x = 0.0; x <= size.width; x += 3) {
      final at = onCable(x);
      cable.lineTo(at.dx, at.dy);
    }
    cable.lineTo(size.width + 2, onCable(size.width).dy);
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeJoin = StrokeJoin.round;
    canvas.drawPath(cable, line..strokeWidth = 2.6 * u..color = const Color(0xFF1C3A34));
    canvas.drawPath(cable.shift(Offset(0, -0.7 * u)), line..strokeWidth = 0.8 * u..color = const Color(0xFF6E9484));
    for (var index = 1; index < bows; index++) {
      final hook = onCable(index * size.width / bows);
      canvas.drawCircle(hook, 3.4 * u, Paint()..color = Palette.goldDeep);
      canvas.drawCircle(hook.translate(-0.5 * u, -0.7 * u), 2.2 * u, Paint()..color = Palette.gold);
    }
  }

  static Sprite _lampSprite(double unit, void Function(Canvas canvas) draw) =>
      Sprite(Rect.fromLTRB(-11 * unit, -3 * unit, 11 * unit, 34 * unit), (canvas) {
        canvas.scale(unit);
        draw(canvas);
      });

  static final _bulb = Path()
    ..moveTo(-3.4, 8.5)
    ..cubicTo(-9.4, 12, -8.6, 21, -4, 26)
    ..cubicTo(-2.4, 27.8, -1, 29.2, 0, 31)
    ..cubicTo(1, 29.2, 2.4, 27.8, 4, 26)
    ..cubicTo(8.6, 21, 9.4, 12, 3.4, 8.5)
    ..close();

  /// The folds of the paper from the socket to the tip. Less light comes through them.
  static final _folds = Path()
    ..moveTo(-1.4, 9)
    ..cubicTo(-4.6, 14, -4.2, 22, -0.6, 29)
    ..moveTo(1.4, 9)
    ..cubicTo(4.6, 14, 4.2, 22, 0.6, 29);

  static void _paintLampPaper(Canvas canvas, Color paper, Color deep) {
    canvas.drawPath(
      _bulb,
      Paint()..shader = Gradient.linear(const Offset(-7, 10), const Offset(7, 26), [Color.lerp(paper, deep, 0.7)!, Color.lerp(deep, Palette.night, 0.4)!]),
    );
    final socket = RRect.fromRectAndRadius(const Rect.fromLTRB(-3.9, 1.5, 3.9, 9.6), const Radius.circular(1.6));
    canvas.drawRRect(
      socket,
      Paint()
        ..shader = Gradient.linear(const Offset(-4, 0), const Offset(4, 0), const [
          Color(0xFF2A5145),
          Color(0xFF4F8070),
          Color(0xFF17322C),
        ], const [
          0,
          0.4,
          1,
        ]),
    );
    canvas.drawRect(const Rect.fromLTRB(-3.9, 7.4, 3.9, 8.4), Paint()..color = Palette.goldPaper);
    canvas.drawCircle(const Offset(0, 0.6), 1.9, Paint()..color = const Color(0xFF2A5145));
  }

  static void _paintLampLight(Canvas canvas, Color color, Color core) {
    canvas.drawPath(
      _bulb,
      Paint()
        ..shader = Gradient.radial(
          const Offset(0, 17.5),
          13,
          [core, Color.lerp(core, color, 0.6)!, color, color.withValues(alpha: 0.5)],
          const [0, 0.24, 0.55, 1],
        ),
    );
    canvas.drawPath(
      _folds,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 0.8
        ..blendMode = BlendMode.dstOut
        ..color = const Color(0x66000000),
    );
  }

  void dispose() {
    _cable?.dispose();
    _sheet?.dispose();
    _cable = null;
    _sheet = null;
    _size = null;
    _lamps = const [];
  }
}

class _Lamp {
  final Offset at;
  final bool isRed;
  final double lean;
  final double own;
  final double period;

  const _Lamp({required this.at, required this.isRed, required this.lean, required this.own, required this.period});
}
