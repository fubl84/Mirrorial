import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui';

import 'package:flutter/painting.dart' show Axis;

import '../../strips.dart';
import '../../tree_glow.dart';
import '../../brush.dart';
import 'decorated_tree.dart';
import 'fir.dart';
import 'snowman.dart';
import '../../sprites.dart';
import 'night.dart';
import 'village.dart';

/// The strip at the bottom: hills under the moon, a village far away, a snowman and the one decorated tree.
///
/// Everything that stands still is one kept picture. Per frame the scene draws that picture and one batch of small
/// lights: the lamps of the tree, the star, the windows, the smoke and a few sparks in the snow.
class WinterScene {
  static const _high = 240.0;
  static const _smokePuffs = 10;

  Size? _size;
  double _pixelRatio = 1;
  Image? _picture;

  /// The same without the light of the tree, and with it. They are only kept while the tree is not all lit.
  ({Strips dark, Strips lit})? _change;
  Image? _sheet;
  SpriteBatch? _batch;
  late _Landscape _land;
  final Paint _paint = Paint()..filterQuality = FilterQuality.low;

  /// Draws and keeps the picture for [size]. Give the pixel ratio of the display where it is not 1.
  void prepare(Size size, {double pixelRatio = 1}) {
    if (size.isEmpty || (_size == size && _pixelRatio == pixelRatio)) return;
    dispose();
    _size = size;
    _pixelRatio = pixelRatio;
    _picture = _draw(_land = _Landscape(size.width * _high / size.height));
    _sheet = _Sheet.draw();
    _batch = SpriteBatch(_land.lights.length * 2 + _land.sparks.length + _smokePuffs + 6);
  }

  Image _draw(_Landscape land) => keepPicture(_size!, _pixelRatio, (canvas) {
        canvas.scale(_size!.height / _high);
        land.paint(canvas);
      });

  void paint(Canvas canvas, Size size, double seconds, {double shown = 1, TreeGlow tree = TreeGlow.lit}) {
    if (size.isEmpty) return;
    prepare(size, pixelRatio: _pixelRatio);
    if (tree.isLit) {
      _forgetTheDark();
    } else {
      _change ??= (
        dark: Strips(_draw(_Landscape(_land.w, isLit: false)), Axis.vertical, pixelRatio: _pixelRatio),
        lit: Strips(_picture!, Axis.vertical, pixelRatio: _pixelRatio),
      );
    }
    if (shown == 0) return;
    final change = _change;
    if (change == null || tree.isDark) {
      drawKept(canvas, change?.dark.picture ?? _picture!, _pixelRatio, _paint..color = Color.fromRGBO(0, 0, 0, shown));
    } else {
      double level(double y) => tree.at(_land.heightOnTree(y * _high / size.height));
      change.dark.draw(canvas, (y) => 1 - level(y), shown: shown);
      change.lit.draw(canvas, level, shown: shown, blend: BlendMode.plus);
    }

    final batch = _batch!..clear();
    final u = size.height / _high;
    void put(Rect sprite, Offset at, double width, {double turn = 0, int rgb = 0xFFFFFF, required double alpha}) =>
        batch.add(sprite, at.dx * u, at.dy * u, scale: width * u / sprite.width, turn: turn, rgb: rgb, alpha: alpha);

    _smoke(put, seconds);
    for (final l in _land.lights) {
      // Two slow waves that never meet again at once: calm, but never the same.
      final wave = 0.5 + 0.32 * math.sin(seconds * l.speed + l.phase) + 0.18 * math.sin(seconds * l.speed * 2.7 + l.phase * 3);
      final height = _land.heightOnTree(l.at.dy) + 0.02 * math.sin(l.phase);
      final on = tree.at(height), flash = tree.flashAt(height);
      put(_Sheet.glow, l.at, 26 + 22 * flash, rgb: l.rgb, alpha: on * (0.16 + 0.62 * wave) + 0.4 * flash);
      put(_Sheet.dot, l.at, 6.4 + 3 * flash, rgb: 0xFFF3D6, alpha: on * (0.35 + 0.65 * wave) + 0.6 * flash);
    }
    final breath = 0.5 + 0.5 * math.sin(seconds * 0.9);
    final flash = tree.flashAt(1);
    put(_Sheet.glow, _land.star, 96 + 90 * flash, rgb: 0xFFC766, alpha: tree.star * (0.20 + 0.18 * breath) + 0.5 * flash);
    put(_Sheet.glint, _land.star, 58 + 12 * breath + 70 * flash,
        turn: 0.06 * math.sin(seconds * 0.5) + 0.5 * flash, rgb: 0xFFF0C8, alpha: tree.star * (0.55 + 0.4 * breath) + 0.6 * flash);
    for (final (i, s) in _land.sparks.indexed) {
      final beat = math.sin(seconds * 0.55 + i * 2.4);
      final rgb = s.isWarm && tree.at(0) > 0.5 ? 0xFFE2B0 : 0xD6E0FF;
      if (beat > 0.72) put(_Sheet.glint, s.at, 13, rgb: rgb, alpha: (beat - 0.72) * 3.2);
    }
    batch.draw(canvas, _sheet!, shown: shown);
  }

  void _smoke(void Function(Rect, Offset, double, {double turn, int rgb, required double alpha}) put, double seconds) {
    const life = 11.0;
    for (var i = 0; i < _smokePuffs; i++) {
      final age = (seconds / life + i / _smokePuffs) % 1;
      final at = _land.chimney + Offset(1.5 + age * 15 + 3.2 * math.sin(age * 5 + i), -2 - age * 48);
      put(_Sheet.puff, at, 8 + 19 * age, turn: age * 2 + i, rgb: 0xB9C2EE, alpha: 0.62 * math.sin(math.pi * math.pow(age, 0.5)));
    }
  }

  void _forgetTheDark() {
    _change?.dark.picture.dispose();
    _change = null;
  }

  void dispose() {
    _picture?.dispose();
    _forgetTheDark();
    _sheet?.dispose();
    _picture = null;
    _sheet = null;
    _batch = null;
    _size = null;
  }
}

/// The small lights, white, so that every use can give them its own colour.
abstract final class _Sheet {
  static const glow = Rect.fromLTWH(0, 0, 64, 64);
  static const puff = Rect.fromLTWH(66, 0, 48, 48);
  static const glint = Rect.fromLTWH(116, 0, 48, 48);
  static const dot = Rect.fromLTWH(166, 0, 16, 16);

  static Image draw() => keepPicture(const Size(184, 64), 1, (canvas) {
        const white = Color(0xFFFFFFFF);
        drawLight(canvas, glow.center, 32, white, blend: BlendMode.srcOver);
        for (final (o, r) in const [(Offset.zero, 24.0), (Offset(-4, 3), 17.0), (Offset(5, -2), 16.0)]) {
          drawLight(canvas, puff.center + o, r, white, strength: 0.5, blend: BlendMode.srcOver);
        }
        for (final (w, h) in const [(24.0, 1.5), (1.5, 24.0)]) {
          canvas.drawPath(
            Path()
              ..moveTo(glint.center.dx - w, glint.center.dy)
              ..quadraticBezierTo(glint.center.dx, glint.center.dy, glint.center.dx, glint.center.dy - h)
              ..quadraticBezierTo(glint.center.dx, glint.center.dy, glint.center.dx + w, glint.center.dy)
              ..quadraticBezierTo(glint.center.dx, glint.center.dy, glint.center.dx, glint.center.dy + h)
              ..quadraticBezierTo(glint.center.dx, glint.center.dy, glint.center.dx - w, glint.center.dy)
              ..close(),
            Paint()..shader = lightPool(glint.center, 24, white),
          );
        }
        drawLight(canvas, glint.center, 9, white, blend: BlendMode.srcOver);
        canvas.drawCircle(dot.center, 7.5,
            Paint()..shader = Gradient.radial(dot.center, 7.5, [white, white.fade(0.9), white.fade(0)], const [0, 0.35, 1]));
      });
}

/// The picture itself, in units of which the strip is 240 high.
class _Landscape {
  final double w;

  /// Whether the tree shines on it. Everything is in the same place either way.
  final bool isLit;
  final List<({Offset at, bool isWarm})> sparks = [];
  late final List<TreeLight> lights;
  late final Offset chimney;
  late final Offset star;

  _Landscape(this.w, {this.isLit = true});

  Offset get _moon => Offset(w * 0.475, 34);
  double get _village => w * 0.285;
  Offset get _tree => Offset(w * 0.735, 213);
  static const _treeHigh = 166.0;
  double heightOnTree(double y) => (_tree.dy - y) / _treeHigh;

  Offset get _snowman => _tree + const Offset(-132, 12);
  Offset get _hareSits => _snowman + const Offset(-116, 7);

  double _far(double x) => 126 + 9 * math.sin(x / 190 + 2.4) + 4 * math.sin(x / 71 + 1);
  double _middle(double x) =>
      157 + 7 * math.sin(x / 171 + 0.4) + 3 * math.sin(x / 63 + 2) - 11 * bell(x - _village, 92) + 5 * bell(x - _village - 210, 70);
  double _near(double x) =>
      188 +
      5 * math.sin(x / 128 + 2.2) +
      2.5 * math.sin(x / 47 + 0.3) -
      17 * bell(x, 90) -
      15 * bell(x - w, 105) +
      7 * bell(x - _village - 60, 110);

  void paint(Canvas canvas) {
    _sky(canvas);
    _mountains(canvas);
    _hill(canvas, _far, const Color(0xFF3B4490), const Color(0xFF211F56), rim: 0.38, seed: 3);
    _firsOnTheFarHill(canvas);
    _hill(canvas, _middle, const Color(0xFF4C5DAC), const Color(0xFF1B2158), rim: 0.55, seed: 5);
    _firsBehindTheVillage(canvas);
    chimney = paintVillage(canvas, _village, (x) => _middle(x) + 5, scale: 1.0);
    final gate = _village + 92;
    final door = _middle(_village) + 11;
    Offset down(double dx, double part) => Offset(_village + dx, mix(door, _near(gate) + 5, part));
    _way(canvas, [(down(5, 0), 1.0), (down(16, 0.16), 1.5), (down(52, 0.36), 2.2), (down(80, 0.64), 3.0), (down(90, 1), 3.8)], stride: 5);
    _firsAroundTheVillage(canvas);
    _firsAtTheEdges(canvas);
    _hill(canvas, _near, const Color(0xFF6D82CC), const Color(0xFF141B4A), rim: 0.9, seed: 9);
    final last = _snowman.dx - 30;
    final bends = math.max(2, ((last - gate) / 130).round());
    _way(
        canvas,
        [
          (Offset(gate, _near(gate) + 2.5), 3.4),
          (Offset(gate + 26, _near(gate) + 11), 4.6),
          for (var i = 1; i < bends; i++) (Offset(mix(gate + 26, last, i / bends), 213 + (i.isEven ? 3.5 : -3)), mix(4.8, 7, i / bends)),
          (Offset(last, 219), 7),
        ],
        stride: 10);
    _fence(canvas, _village - 128, 7);
    _dusk(canvas);
    if (isLit) _light(canvas);
    _hollowUnderTheTree(canvas);
    star = starOn(_tree, _treeHigh);
    final around = Offset.zero & Size(w, 240);
    if (isLit) {
      lights = paintDecoratedTree(canvas, _tree, _treeHigh);
      paintStar(canvas, star, 10.5);
      _hare(canvas, _hareSits);
    } else {
      inTheNight(canvas, around, 0.42, () {
        lights = paintDecoratedTree(canvas, _tree, _treeHigh, isLit: false);
        inTheNight(canvas, around, 0.45, () => paintStar(canvas, star, 10.5, isLit: false));
      });
      inTheNight(canvas, around, 0.2, () => _hare(canvas, _hareSits));
    }
    paintSnowman(canvas, _snowman, scale: 0.93, isTreeLit: isLit);
    _sparks(canvas);
  }

  void _sky(Canvas canvas) {
    canvas.drawRect(
      Rect.fromLTWH(0, 0, w, 240),
      Paint()
        ..shader = Gradient.linear(
          Offset.zero,
          const Offset(0, 150),
          [Night.skyMid.fade(0), Night.skyMid.fade(0.55), Night.skyLow.to(Night.skyMid, 0.35).fade(0.92), Night.skyLow],
          const [0, 0.32, 0.68, 1],
        ),
    );
    final dice = math.Random(11);
    for (var i = 0; i < w / 13; i++) {
      final at = Offset(dice.nextDouble() * w, 10 + dice.nextDouble() * 80);
      final size = math.pow(dice.nextDouble(), 4).toDouble();
      if ((at - _moon).distance < 30 || (at.dx - _tree.dx).abs() < 26) continue;
      canvas.drawCircle(at, 0.42 + size * 0.55, Paint()..color = Night.moon.fade(0.35 + 0.6 * size));
      if (size > 0.6) drawLight(canvas, at, 5, Night.moonlight, strength: 0.4);
    }
    // The moon: a crescent with the dark part just visible.
    final halo = Rect.fromLTRB(_moon.dx - 130, 0, _moon.dx + 130, 170);
    canvas.saveLayer(halo, Paint()..blendMode = BlendMode.screen);
    drawLight(canvas, _moon, 128, const Color(0xFF8FA2F0), strength: 0.32, blend: BlendMode.srcOver);
    canvas
      ..drawRect(
          halo,
          Paint()
            ..blendMode = BlendMode.dstIn
            ..shader = Gradient.linear(Offset.zero, const Offset(0, 44), const [Color(0x00FFFFFF), Color(0xFFFFFFFF)]))
      ..restore();
    drawLight(canvas, _moon, 30, const Color(0xFFD6DEFF), strength: 0.5);
    final disc = Path()..addOval(Rect.fromCircle(center: _moon, radius: 13));
    final bite = Path()..addOval(Rect.fromCircle(center: _moon + const Offset(-6.4, -3.4), radius: 11.6));
    canvas
      ..drawPath(disc, Paint()..color = const Color(0xFF2A3068).fade(0.45))
      ..drawPath(
          Path.combine(PathOperation.difference, disc, bite),
          Paint()
            ..shader =
                Gradient.linear(_moon + const Offset(12, 8), _moon - const Offset(6, 6), const [Color(0xFFFFF7E0), Color(0xFFC6D0F6)]));
  }

  /// Two ranges far away, worn soft, the front one with moonlight in its gullies.
  void _mountains(Canvas canvas) {
    _range(canvas, seed: 8, base: 108, high: 30, wide: 210, upper: const Color(0xFF2F2F70), lower: const Color(0xFF2A2862), snow: 0.16);
    _mist(canvas, 84, 116, const Color(0xFF38367A), 0.55);
    _range(canvas, seed: 15, base: 121, high: 37, wide: 285, upper: const Color(0xFF3C4189), lower: const Color(0xFF2D2C6B), snow: 0.33);
    _mist(canvas, 98, 134, const Color(0xFF3D3E88), 0.7);
  }

  void _range(Canvas canvas,
      {required int seed,
      required double base,
      required double high,
      required double wide,
      required Color upper,
      required Color lower,
      required double snow}) {
    final dice = math.Random(seed);
    final tops = <Offset>[];
    for (var x = -wide * dice.nextDouble(); x < w + wide; x += wide * (0.42 + dice.nextDouble() * 0.75)) {
      tops.add(Offset(x, high * (0.45 + 0.55 * dice.nextDouble())));
    }
    final rough = [for (var i = 0; i < 64; i++) dice.nextDouble()];
    double noise(double x, double grain) {
      final at = x / grain + 1000;
      final i = at.floor();
      final t = at - i;
      return mix(rough[i % 64], rough[(i + 1) % 64], t * t * (3 - 2 * t)) - 0.5;
    }

    // Each top falls off in a long hollow curve; the highest one wins, so the ridges run into each other.
    double line(double x) {
      var up = 0.0;
      for (final (i, top) in tops.indexed) {
        final reach = wide * (x < top.dx ? 0.62 + 0.3 * rough[i] : 0.92 - 0.3 * rough[i]);
        final near = 1 - (x - top.dx).abs() / reach;
        if (near > 0) up = math.max(up, top.dy * math.pow(near, 1.35));
      }
      return base - up + noise(x, 27) * high * 0.18 + noise(x, 11) * high * 0.07;
    }

    final ridge = strokeThrough([for (var x = -10.0; x <= w + 10; x += 4) Offset(x, line(x))]);
    final body = Path.from(ridge)
      ..lineTo(w + 10, 240)
      ..lineTo(-10, 240)
      ..close();
    canvas
      ..drawPath(body, Paint()..shader = Gradient.linear(Offset(0, base - high), Offset(0, base + 8), [upper, lower]))
      ..save()
      ..clipPath(body);
    // Moonlight on the slopes that face the moon: many thin ribs that fade out downhill.
    for (var x = -10.0; x < w + 10; x += 3.4) {
      final toMoon = (_moon.dx - x).sign;
      final slope = (line(x + 3) - line(x - 3)) / 6 * toMoon;
      if (slope < 0.02) continue;
      final y = line(x);
      final long = (base - y) * (0.45 + 0.55 * (noise(x, 9) + 0.5)) + 3;
      final light = snow * (0.35 + 0.65 * bell(x - _moon.dx, 300)) * math.min(1, slope * 3.2);
      final rib = Path()
        ..moveTo(x - 2.4, y - 2)
        ..lineTo(x + 2.4, y - 2)
        ..quadraticBezierTo(x + 2.6 + toMoon * long * 0.35, y + long * 0.5, x + toMoon * long * 0.62, y + long)
        ..quadraticBezierTo(x - 1.6 + toMoon * long * 0.2, y + long * 0.5, x - 2.4, y - 2)
        ..close();
      canvas.drawPath(
          rib,
          Paint()
            ..shader = Gradient.linear(
                Offset(0, y - 1), Offset(0, y + long), [const Color(0xFFA9B6F2).fade(light), const Color(0xFFA9B6F2).fade(0)]));
    }
    canvas
      ..drawPath(
        ridge,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.3
          ..color = Night.moonlight.fade(0.32 * snow),
      )
      ..restore();
  }

  void _mist(Canvas canvas, double top, double bottom, Color colour, double alpha) => canvas.drawRect(
        Rect.fromLTRB(0, top, w, 240),
        Paint()..shader = Gradient.linear(Offset(0, top), Offset(0, bottom), [colour.fade(0), colour.fade(alpha)]),
      );

  /// A hill with moonlight along its edge and soft folds in the snow.
  void _hill(Canvas canvas, double Function(double) line, Color upper, Color lower, {required double rim, required int seed}) {
    final edge = [for (var x = -20.0; x <= w + 20; x += 10) Offset(x, line(x))];
    final ridge = strokeThrough(edge);
    final body = Path.from(ridge)
      ..lineTo(w + 20, 250)
      ..lineTo(-20, 250)
      ..close();
    final top = edge.map((p) => p.dy).reduce(math.min);
    canvas
      ..drawPath(body,
          Paint()..shader = Gradient.linear(Offset(0, top), Offset(0, top + 66), [upper, upper.to(lower, 0.62), lower], const [0, 0.45, 1]))
      ..save()
      ..clipPath(body);
    drawLight(canvas, Offset(_moon.dx, line(_moon.dx)), 330, Night.moonlight, strength: 0.42 * rim, squash: 0.16);

    // Drifts: each has a crest in the moonlight and runs out softly downhill.
    final dice = math.Random(seed);
    for (var i = 0; i < w / 58; i++) {
      final x = (i + dice.nextDouble()) * 58;
      final y = line(x) + 5 + dice.nextDouble() * 32;
      final long = 60 + dice.nextDouble() * 110;
      final high = 5 + dice.nextDouble() * 9;
      final bend = (dice.nextDouble() - 0.5) * 7;
      final crest = [
        Offset(x - long / 2, y + 4),
        Offset(x - long * 0.2, y - 1 + bend * 0.3),
        Offset(x + long * 0.14, y - 1.5),
        Offset(x + long / 2, y + 4 + bend)
      ];
      final drift = strokeThrough(crest)
        ..quadraticBezierTo(x + long * 0.1, y + high * 1.6, crest.first.dx, crest.first.dy)
        ..close();
      final colour = i % 3 == 2 ? Night.snowDeep : Night.moonlight;
      canvas.drawPath(
        drift,
        Paint()
          ..shader = Gradient.radial(
              Offset(x, y - 1),
              long * 0.5,
              [colour.fade(0.26 * (0.5 + 0.5 * rim)), colour.fade(0.09), colour.fade(0)],
              const [0, 0.55, 1],
              TileMode.clamp,
              _flat(y - 1, 0.24)),
      );
    }

    Shader along(double strength) => Gradient.linear(
          Offset.zero,
          Offset(w, 0),
          [for (var i = 0; i <= 8; i++) Night.moonlight.fade(strength * (0.28 + 0.72 * bell(w * i / 8 - _moon.dx, w * 0.24)))],
          [for (var i = 0; i <= 8; i++) i / 8],
        );
    for (final (width, strength) in [(9.0, 0.12), (4.5, 0.2), (1.8, 0.75)]) {
      canvas.drawPath(
        ridge,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = width
          ..shader = along(strength * rim),
      );
    }
    canvas.restore();
  }

  static Float64List _flat(double y, double squash) => Float64List(16)
    ..[0] = 1
    ..[5] = squash
    ..[10] = 1
    ..[13] = y * (1 - squash)
    ..[15] = 1;

  double _lightAt(double x) => ((_moon.dx - x) / 160).clamp(-1.0, 1.0);

  void _fir(Canvas canvas, double x, double Function(double) ground, double height, int seed, FirTones tones, {double sink = 3}) =>
      paintFir(canvas, foot: Offset(x, ground(x) + sink), height: height, seed: seed, tones: tones, light: _lightAt(x));

  void _firsOnTheFarHill(Canvas canvas) {
    final dice = math.Random(21);
    final tones = FirTones.near.into(const Color(0xFF3A438C), 0.62);
    for (var x = 6.0; x < w; x += 11 + dice.nextDouble() * 15) {
      if (math.sin(x / 57 + 1.3) + 0.35 * math.sin(x / 19) < 0.05 || (x - _village).abs() < 60 || (x - _moon.dx).abs() < 26) continue;
      _fir(canvas, x, _far, 15 + dice.nextDouble() * 13, dice.nextInt(999), tones, sink: 2);
    }
    _mist(canvas, 112, 160, const Color(0xFF39408A), 0.55);
  }

  void _firsBehindTheVillage(Canvas canvas) {
    final tones = FirTones.near.into(const Color(0xFF35407F), 0.42);
    for (final (i, dx) in const [-104.0, -92, -66, -12, 26, 54, 80, 93, 106].indexed) {
      _fir(canvas, _village + dx, _middle, 26.0 + (i * 7) % 13, 40 + i, tones);
    }
  }

  void _firsAroundTheVillage(Canvas canvas) {
    final dice = math.Random(33);
    final tones = FirTones.near.into(const Color(0xFF2E3A7A), 0.26);
    for (var x = 30.0; x < w; x += 78 + dice.nextDouble() * 92) {
      // Small families: a tall one and its young, close together.
      final tall = 42 + dice.nextDouble() * 22;
      for (final (dx, part) in [(-15.0, 0.62), (17.0, 0.74), (31.0, 0.45), (0.0, 1.0)].skip(dice.nextInt(3))) {
        final at = x + dx * (0.85 + dice.nextDouble() * 0.4);
        final seed = dice.nextInt(999);
        if ((at - _village).abs() < 122 || (at - _snowman.dx).abs() < 62 || (at - _tree.dx).abs() < 78) continue;
        _fir(canvas, at, _middle, tall * part, seed, tones, sink: 7 + (1 - part) * 5);
      }
    }
    _mist(canvas, 150, 200, const Color(0xFF34408A), 0.42);
  }

  void _firsAtTheEdges(Canvas canvas) {
    const tones = FirTones.near;
    final back = tones.into(const Color(0xFF26316E), 0.16);
    for (final (x, height, seed) in [(92.0, 78.0, 71), (w - 128, 84.0, 72)]) {
      _fir(canvas, x, _near, height, seed, back, sink: 6);
    }
    for (final (x, height, seed) in [(4.0, 132.0, 81), (w - 4, 148.0, 82), (54.0, 116.0, 83), (w - 68, 122.0, 84)]) {
      _fir(canvas, x, _near, height, seed, tones, sink: 8);
    }
    if (w > 1500) {
      for (final (part, height, seed) in const [
        (0.115, 98.0, 91),
        (0.142, 74.0, 92),
        (0.455, 88.0, 93),
        (0.478, 112.0, 94),
        (0.885, 92.0, 95)
      ]) {
        _fir(canvas, w * part, _near, height, seed, back, sink: 7);
      }
    }
  }

  void _dusk(Canvas canvas) {
    // The foreground sinks into the dark, so the glass stays a mirror right down to the frame.
    canvas.drawRect(
      Rect.fromLTRB(0, 204, w, 240),
      Paint()
        ..shader = Gradient.linear(
            const Offset(0, 204), const Offset(0, 240), [const Color(0xFF090D2B).fade(0), const Color(0xFF090D2B).fade(0.66)]),
    );
  }

  void _light(Canvas canvas) {
    // The tree lights the snow around it.
    drawLight(canvas, _tree + const Offset(0, 4), 235, const Color(0xFFFF9C45), strength: 0.75, squash: 0.17);
    drawLight(canvas, _tree + const Offset(0, 5), 120, const Color(0xFFFFD08A), strength: 0.85, squash: 0.2);
    // The snowman throws a long shadow away from it.
    final from = _snowman;
    canvas.drawPath(
      strokeThrough([
        from + const Offset(20, 2),
        from + const Offset(-30, -7),
        from + const Offset(-112, -5),
        from + const Offset(-150, 1),
        from + const Offset(-104, 7),
        from + const Offset(-26, 8),
      ], closed: true),
      Paint()
        ..color = const Color(0xFF0E1440).fade(0.5)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 3),
    );
  }

  /// The boughs touch the snow: a dark hollow at the trunk, and the light of the lowest lamps around it.
  void _hollowUnderTheTree(Canvas canvas) {
    drawLight(canvas, _tree + const Offset(0, 1), 58, const Color(0xFF1A1238), strength: 1.5, squash: 0.15, blend: BlendMode.srcOver);
    if (!isLit) return;
    for (final (dx, r) in const [(-30.0, 66.0), (34.0, 62.0)]) {
      drawLight(canvas, _tree + Offset(dx, 9), r, const Color(0xFFFFDFA8), strength: 0.5, squash: 0.17);
    }
  }

  /// A trodden way from the village to the snowman. It leads the eye from the small lights to the large one.
  void _way(Canvas canvas, List<(Offset, double)> steps, {required double stride}) {
    final upper = [for (final (at, half) in steps) at - Offset(half * 0.3, half)];
    final lower = [for (final (at, half) in steps) at + Offset(half * 0.3, half)];
    final way = strokeThrough(upper)
      ..lineTo(lower.last.dx, lower.last.dy)
      ..extendWithPath(strokeThrough(lower.reversed.toList()), Offset.zero)
      ..close();
    canvas
      ..drawPath(
          way, Paint()..shader = Gradient.linear(steps.first.$1, steps.last.$1, [Night.snowDeep.fade(0.30), Night.snowDeep.fade(0.52)]))
      ..drawPath(
        strokeThrough(lower),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.1
          ..color = Night.moonlight.fade(0.42),
      );
    // Somebody has walked here.
    final middle = strokeThrough([for (final (at, _) in steps) at]).computeMetrics().single;
    var left = true;
    for (var d = stride; d < middle.length - stride * 0.4; d += stride) {
      final step = middle.getTangentForOffset(d)!;
      final part = d / middle.length;
      final half = mix(steps.first.$2, steps.last.$2, part);
      final at = step.position + Offset(0, half * (left ? -0.36 : 0.36));
      canvas
        ..drawOval(Rect.fromCenter(center: at + Offset(0.3, half * 0.10), width: half * 0.95, height: half * 0.44),
            Paint()..color = Night.moonlight.fade(0.32))
        ..drawOval(
            Rect.fromCenter(center: at, width: half * 0.95, height: half * 0.40), Paint()..color = const Color(0xFF111A48).fade(0.8));
      left = !left;
    }
  }

  void _fence(Canvas canvas, double from, int posts) {
    final dice = math.Random(6);
    final wood = Paint()..color = const Color(0xFF241D42);
    final feet = [for (var i = 0; i < posts; i++) Offset(from + i * 21 + dice.nextDouble() * 3, _near(from + i * 21) + 8 + i * 1.3)];
    Offset top(int i, double y) => feet[i] - Offset(0, y);
    for (var i = 0; i < posts - 1; i++) {
      for (final y in const [5.5, 11.0]) {
        final a = top(i, y + dice.nextDouble()), b = top(i + 1, y + dice.nextDouble());
        canvas
          ..drawLine(
              a,
              b,
              Paint()
                ..color = wood.color
                ..strokeWidth = 1.9)
          ..drawPath(
            strokeThrough([a - const Offset(-1.5, 1.2), Offset.lerp(a, b, 0.5)! - const Offset(0, 1.9), b - const Offset(1.5, 1.2)]),
            Paint()
              ..style = PaintingStyle.stroke
              ..strokeWidth = 1.5
              ..strokeCap = StrokeCap.round
              ..color = Night.snowLit.to(Night.snowMid, 0.3),
          );
      }
    }
    for (final (i, foot) in feet.indexed) {
      final high = 15.5 + dice.nextDouble() * 2.5;
      canvas
        ..save()
        ..translate(foot.dx, foot.dy)
        ..rotate((dice.nextDouble() - 0.5) * 0.14)
        ..drawRRect(RRect.fromLTRBR(-1.8, -high, 1.8, 1, const Radius.circular(1)), wood)
        ..drawRect(Rect.fromLTRB(0.7, -high, 1.8, 0), Paint()..color = Night.snowMid.fade(0.55))
        ..drawPath(
          strokeThrough([
            Offset(-2.5, -high + 0.5),
            Offset(-1.9, -high - 1.7),
            Offset(0.3, -high - 2.7),
            Offset(2, -high - 1.5),
            Offset(2.5, -high + 0.8),
            Offset(0, -high + 0.2)
          ], closed: true),
          Paint()..color = Night.snowLit,
        )
        ..restore();
      drawLight(canvas, foot + const Offset(0, 1), 7, Night.moonlight, strength: 0.4 + 0.02 * i, squash: 0.3);
    }
  }

  /// A hare that has come to look at the lights.
  void _hare(Canvas canvas, Offset foot) {
    canvas
      ..save()
      ..translate(foot.dx, foot.dy)
      ..scale(1.12);
    drawLight(canvas, const Offset(-6, 0), 22, const Color(0xFF0C1138), strength: 0.9, squash: 0.2, blend: BlendMode.srcOver);
    const cold = Color(0xFFA3ABDF), deep = Color(0xFF5B5C9C), warm = Color(0xFFFFD09A);
    Paint fur(Offset from, Offset to) => Paint()..shader = Gradient.linear(from, to, const [cold, deep, warm], const [0, 0.62, 1]);
    // Ears, one of them listening backwards.
    for (final (turn, long) in const [(-0.62, 10.5), (0.02, 12.0)]) {
      canvas
        ..save()
        ..translate(4.6, -18.6)
        ..rotate(turn)
        ..drawPath(
            strokeThrough(
                [const Offset(-1.2, 1), Offset(-2.1, -long * 0.55), Offset(0, -long), Offset(1.9, -long * 0.55), const Offset(1.3, 1)],
                closed: true),
            fur(const Offset(-3, 0), const Offset(3, 0)))
        ..drawPath(
            strokeThrough([Offset(0.1, -long * 0.2), Offset(-0.2, -long * 0.5), Offset(0.1, -long * 0.8)]),
            Paint()
              ..style = PaintingStyle.stroke
              ..strokeWidth = 1.1
              ..strokeCap = StrokeCap.round
              ..color = const Color(0xFFC98C98).fade(0.7))
        ..restore();
    }
    canvas
      ..drawCircle(const Offset(-9.8, -3.4), 2.7, Paint()..color = const Color(0xFFC9D4FB))
      ..drawPath(
        strokeThrough(const [
          Offset(-9.6, -1),
          Offset(-9.8, -7),
          Offset(-5.4, -12.6),
          Offset(0.6, -14.6),
          Offset(4.8, -11),
          Offset(5.6, -5),
          Offset(5.2, 0.4),
          Offset(-3, 0.9)
        ], closed: true),
        fur(const Offset(-9, -9), const Offset(8, -5)),
      )
      ..drawPath(
        strokeThrough(
            const [Offset(-7.6, -1), Offset(-6.4, -6.4), Offset(-1.8, -7), Offset(1, -3), Offset(3.4, -0.6), Offset(3, 0.9), Offset(-4, 1)],
            closed: true),
        Paint()..color = cold.fade(0.45),
      )
      ..drawPath(
        strokeThrough(const [
          Offset(0.8, -16),
          Offset(3.6, -20.2),
          Offset(8, -19.6),
          Offset(11.4, -16),
          Offset(10.6, -13.4),
          Offset(6, -11.6),
          Offset(1.8, -12.4)
        ], closed: true),
        fur(const Offset(1, -18), const Offset(13, -14)),
      )
      ..drawCircle(const Offset(7.3, -16.8), 1.05, Paint()..color = const Color(0xFF11102A))
      ..drawCircle(const Offset(7.7, -17.2), 0.36, Paint()..color = const Color(0xFFFFE9C0))
      ..drawCircle(const Offset(11.2, -15.2), 0.6, Paint()..color = const Color(0xFF3A2540));
    canvas.restore();
  }

  void _sparks(Canvas canvas) {
    final dice = math.Random(17);
    for (var i = 0; i < w / 30; i++) {
      final x = dice.nextDouble() * w;
      final at = Offset(x, _near(x) + 5 + dice.nextDouble() * 34);
      if (at.dy > 234 ||
          (at - _snowman).distance < 52 ||
          (at - _hareSits).distance < 28 ||
          ((at.dx - _tree.dx).abs() < 72 && at.dy < 222)) {
        continue;
      }
      final isWarm = (at.dx - _tree.dx).abs() < 130;
      canvas.drawCircle(at, 0.7, Paint()..color = (isWarm && isLit ? const Color(0xFFFFE9C4) : Night.moon).fade(0.6));
      if (i.isEven) sparks.add((at: at, isWarm: isWarm));
    }
  }
}
