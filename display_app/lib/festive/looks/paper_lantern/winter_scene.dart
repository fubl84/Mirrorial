import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter/painting.dart' show Axis;

import '../../strips.dart';
import '../../tree_glow.dart';
import 'christmas_tree.dart';
import 'lights.dart';
import 'palette.dart';
import 'snowman.dart';
import 'spruce.dart';
import 'sprites.dart';

/// A winter night of cut paper with light behind it: hills, snowy spruces, a village, a snowman and one Christmas tree.
///
/// All paper is one kept picture. Only the lights move: they are one draw call of small sprites.
class WinterScene {
  /// The drawing is made for a strip of this height and any width, and scaled to the real one.
  static const designHeight = 240.0;

  Size? _size;
  double _unit = 1;
  Image? _paper;

  /// The same without the light of the tree, and with it. They are only kept while the tree is not all lit.
  ({Strips dark, Strips lit})? _change;
  late _Landscape _landscape;
  SpriteSheet? _sheet;
  late SpriteBatch _batch;
  List<Light> _lights = const [];

  final _keep = Paint()..filterQuality = FilterQuality.low;
  final _shine = Paint()
    ..filterQuality = FilterQuality.low
    ..blendMode = BlendMode.plus;

  /// Draws the paper for [size]. Does nothing when it is there already.
  void prepare(Size size) {
    if (size == _size || size.isEmpty) {
      return;
    }
    dispose();
    _size = size;
    _unit = size.height / designHeight;
    _landscape = _Landscape(size.width / _unit);
    _paper = _draw(_landscape);
    _sheet = SpriteSheet([for (final kind in LightKind.values) kind.sprite(_unit)]);
    _batch = SpriteBatch(_sheet!, _lights.length);
  }

  Image _draw(_Landscape landscape) => keepPicture(_size!, (canvas) {
        canvas.scale(_unit);
        _lights = landscape.paint(canvas);
      });

  void paint(Canvas canvas, Size size, double seconds, {double shown = 1, TreeGlow tree = TreeGlow.lit}) {
    prepare(size);
    final paper = _paper;
    if (paper == null) {
      return;
    }
    if (tree.isLit) {
      _forgetTheDark();
    } else {
      _change ??= (
        dark: Strips(_draw(_Landscape(_landscape.width, isLit: false)), Axis.vertical),
        lit: Strips(paper, Axis.vertical),
      );
    }
    if (shown == 0) {
      return;
    }
    _keep.color = _shine.color = Color.fromRGBO(0, 0, 0, shown);
    final change = _change;
    if (change == null || tree.isDark) {
      canvas.drawImage(change?.dark.picture ?? paper, Offset.zero, _keep);
    } else {
      double level(double y) => tree.at(_landscape.heightOnTree(y / _unit));
      change.dark.draw(canvas, (y) => 1 - level(y), shown: shown);
      change.lit.draw(canvas, level, shown: shown, blend: BlendMode.plus);
    }
    for (final light in _lights) {
      _batch.add(
        light.kind.index,
        light.at.dx * _unit,
        light.at.dy * _unit,
        scale: light.scale * (1 + 0.8 * light.flashAt(tree)),
        alpha: light.levelAt(seconds, tree),
      );
    }
    _batch.draw(canvas, _shine);
  }

  void _forgetTheDark() {
    _change?.dark.picture.dispose();
    _change = null;
  }

  void dispose() {
    _paper?.dispose();
    _forgetTheDark();
    _sheet?.dispose();
    _paper = null;
    _sheet = null;
    _size = null;
    _lights = const [];
  }
}

/// Where everything stands on a strip that is [width] wide and [WinterScene.designHeight] high.
class _Landscape {
  final double width;

  /// Whether the tree shines on it. Everything is in the same place either way.
  final bool isLit;
  final _windows = <Light>[];
  final _random = math.Random(2412);

  _Landscape(this.width, {this.isLit = true});

  static const _height = WinterScene.designHeight;

  double get _treeX => width * 0.665;
  Offset get _tree => Offset(_treeX, _stage(_treeX) + 5);
  double heightOnTree(double y) => ChristmasTree.heightOf(_tree, y);
  double get _snowmanX => _treeX - 172;

  double get _villageX => width * 0.235;

  /// A hill around [middle], both as parts of the width, so that the hills cross each other the same way on every screen.
  double _hill(double x, double middle, double reach, double height) => height * math.exp(-math.pow((x / width - middle) / reach, 2));

  double _far(double x) =>
      154 - _hill(x, 0.50, 0.17, 28) - _hill(x, 0.98, 0.14, 24) - _hill(x, 0.04, 0.10, 12) + 2.5 * math.sin(x / 47) + 1.5 * math.sin(x / 21);
  double _middle(double x) => 189 - _hill(x, 0.235, 0.17, 33) - _hill(x, 0.84, 0.10, 20) + 2 * math.sin(x / 53 + 1) + math.sin(x / 19);
  double _near(double x) => 214 - _hill(x, 0.0, 0.17, 20) - _hill(x, 1.0, 0.20, 24) + 2 * math.sin(x / 61 + 1);
  double _stage(double x) => 218 - _hill(x, 0.58, 0.20, 9) + 1.6 * math.sin(x / 71) + 0.8 * math.sin(x / 29);
  double _front(double x) => 235 - _hill(x, 0.16, 0.15, 6) - _hill(x, 0.90, 0.12, 5) + 1.5 * math.sin(x / 83 + 4) + math.sin(x / 37);

  List<Light> paint(Canvas canvas) {
    _paintGlow(canvas);
    _paintSheet(canvas, _farPaper(), Palette.paperFar, top: 100, snow: 1.0, light: 0.5);
    _paintVillage(canvas);
    _paintSheet(canvas, _middlePaper(), Palette.paperMiddle, top: 130, snow: 1.5, light: 0.66);
    _paintContour(canvas, _middle, 10, 0.34);
    _paintContour(canvas, _middle, 19, 0.16);
    _paintSheet(canvas, _ridge(_near), Palette.paperNear, top: 185, snow: 1.8, light: 0.62, softSnow: 0.2);
    _paintNearTrees(canvas);
    _paintSheet(canvas, _ridge(_stage), Palette.stage, top: 205, snow: 2.2, light: 0.85, softSnow: 0.45);
    final tree = ChristmasTree(_tree, isLit: isLit).paint(canvas);
    final lantern = Snowman(Offset(_snowmanX, _stage(_snowmanX) + 6)).paint(canvas);
    _paintSheet(canvas, _ridge(_front), Palette.night, top: 224, snow: 1, light: 0.22);
    _paintPinholes(canvas);
    return [..._windows, ...tree, ...lantern];
  }

  /// The light behind the farthest hill: cool along the whole width, warm behind the tree.
  void _paintGlow(Canvas canvas) {
    canvas.drawRect(
      Rect.fromLTRB(0, 40, width, _height),
      Paint()
        ..shader = Gradient.linear(const Offset(0, 40), const Offset(0, 160), const [
          Color(0x00182B5A),
          Color(0x33182B5A),
          Color(0x882C4684),
        ], const [
          0,
          0.5,
          1,
        ]),
    );
    canvas.save();
    canvas.translate(_treeX - 70, 158);
    canvas.scale(2.7, 1);
    canvas.drawCircle(
      Offset.zero,
      112,
      Paint()
        ..shader = Gradient.radial(Offset.zero, 112, isLit ? const [
          Color(0xCCF0A654),
          Color(0x7AB8703F),
          Color(0x2E6E4454),
          Color(0x00483458),
        ] : const [
          Color(0x805C78BE),
          Color(0x4D44609F),
          Color(0x1F2C4684),
          Color(0x002C4684),
        ], const [
          0,
          0.32,
          0.66,
          1,
        ]),
    );
    canvas.restore();
  }

  Path _ridge(double Function(double x) ridge) {
    final path = Path()..moveTo(-10, _height + 30);
    for (var x = -10.0; x <= width + 10; x += 3) {
      path.lineTo(x, ridge(x));
    }
    return path
      ..lineTo(width + 10, _height + 30)
      ..close();
  }

  /// Cool light over the width, warm around the tree when it is lit.
  Shader _light(double alpha) {
    final far = Palette.snow.withValues(alpha: alpha * 0.8);
    final near = isLit ? const Color(0xFFFFDCA8).withValues(alpha: alpha) : far;
    return Gradient.linear(Offset(_treeX - 330, 0), Offset(_treeX + 270, 0), [far, near, near, far], const [0, 0.45, 0.65, 1]);
  }

  /// One sheet: the light that comes past its edge, snow on every edge that looks up, and the dark paper.
  void _paintSheet(
    Canvas canvas,
    Path path,
    Color paper, {
    required double top,
    required double snow,
    required double light,
    double softSnow = 0,
  }) {
    canvas.drawPath(
      path,
      Paint()
        ..shader = _light(0.42)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 8),
    );
    canvas.save();
    canvas.clipPath(path);
    canvas.drawPath(path, Paint()..shader = _light(light));
    canvas.drawPath(
      path.shift(Offset(0, snow)),
      Paint()..shader = Gradient.linear(Offset(0, top), const Offset(0, _height), [paper, Color.lerp(paper, Palette.night, 0.8)!]),
    );
    // Snow catches the light a little below the edge too.
    canvas.drawPath(
      path,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 5 * snow
        ..shader = _light(softSnow)
        ..maskFilter = MaskFilter.blur(BlurStyle.normal, 2.2 * snow),
    );
    canvas.restore();
  }

  Path _farPaper() {
    final path = _ridge(_far);
    for (var x = 14.0; x < width; x += 9 + 22 * _random.nextDouble()) {
      // Woods and clearings take turns.
      if (math.sin(x / 74 + 1.1) > -0.1) {
        final height = 15 + 13 * _random.nextDouble();
        Spruce(_random, foot: Offset(x, _far(x) + 2), height: height, width: height * 0.5, count: 4).addTo(path);
      }
    }
    return path;
  }

  Path _middlePaper() {
    final path = _ridge(_middle);
    for (var x = 20.0; x < width; x += 17 + 40 * _random.nextDouble()) {
      final isVillage = (x - _villageX).abs() < 84;
      if (!isVillage && math.sin(x / 91 + 4.0) > -0.35) {
        final height = 30 + 24 * _random.nextDouble();
        Spruce(_random, foot: Offset(x, _middle(x) + 3), height: height, width: height * 0.54, count: 5).addTo(path);
      }
    }
    return path;
  }

  void _paintVillage(Canvas canvas) {
    _paintHouse(canvas, _villageX - 46, 20, 13, 12);
    _paintChurch(canvas, _villageX - 14);
    _paintHouse(canvas, _villageX + 40, 25, 15, 14);
  }

  void _paintHouse(Canvas canvas, double x, double width, double wall, double roof) {
    final base = _middle(x) + 3;
    final house = Path()
      ..moveTo(x - width / 2, base)
      ..lineTo(x - width / 2, base - wall)
      ..lineTo(x - width / 2 - 2.5, base - wall)
      ..lineTo(x, base - wall - roof)
      ..lineTo(x + width / 2 + 2.5, base - wall)
      ..lineTo(x + width / 2, base - wall)
      ..lineTo(x + width / 2, base)
      ..close();
    _paintSheet(canvas, house, Palette.paperMiddle, top: base - 30, snow: 2, light: 0.85);
    for (final side in const [-1, 1]) {
      _paintWindow(canvas, Offset(x + side * width * 0.22, base - wall * 0.62), 4, 5);
    }
  }

  void _paintChurch(Canvas canvas, double x) {
    final base = _middle(x) + 3;
    final church = Path()
      ..moveTo(x - 9, base)
      ..lineTo(x - 9, base - 34)
      ..lineTo(x - 11, base - 34)
      ..quadraticBezierTo(x - 2.5, base - 42, x, base - 64)
      ..quadraticBezierTo(x + 2.5, base - 42, x + 11, base - 34)
      ..lineTo(x + 9, base - 34)
      ..lineTo(x + 9, base - 22)
      ..lineTo(x + 27, base - 12)
      ..lineTo(x + 25, base - 12)
      ..lineTo(x + 25, base)
      ..close();
    _paintSheet(canvas, church, Palette.paperMiddle, top: base - 60, snow: 2, light: 0.85);
    _paintWindow(canvas, Offset(x, base - 26), 4.4, 8);
    _paintWindow(canvas, Offset(x + 17, base - 6), 3.4, 5);
  }

  void _paintWindow(Canvas canvas, Offset at, double width, double height) {
    canvas.drawRRect(
      RRect.fromRectAndCorners(
        Rect.fromCenter(center: at, width: width, height: height),
        topLeft: Radius.circular(width / 2),
        topRight: Radius.circular(width / 2),
      ),
      Paint()..color = Palette.gold,
    );
    _windows.add(Light(LightKind.window, at, low: 0.35, high: 0.6, period: 5 + 4 * _random.nextDouble(), own: _random.nextDouble() * 6));
  }

  void _paintNearTrees(Canvas canvas) {
    final places = [
      (width * 0.03 + 6, 94.0),
      (width * 0.03 + 102, 80.0),
      (width * 0.03 + 54, 132.0),
      (width * 0.97 - 104, 84.0),
      (width * 0.97 - 2, 104.0),
      (width * 0.97 - 52, 150.0),
    ];
    for (final (x, height) in places) {
      _paintSnowySpruce(canvas, Spruce(_random, foot: Offset(x, _stage(x) + 3), height: height, width: height * 0.56));
    }
  }

  void _paintSnowySpruce(Canvas canvas, Spruce spruce) {
    final whole = Path();
    spruce.addTo(whole);
    canvas.drawPath(
      whole,
      Paint()
        ..shader = _light(0.34)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 7),
    );
    canvas.drawPath(spruce.trunk, Paint()..color = Palette.night);
    for (final skirt in spruce.skirts) {
      canvas.drawPath(
        skirt.path.shift(const Offset(0, 3)),
        Paint()
          ..color = const Color(0x99030612)
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 2.5),
      );
      canvas.drawPath(
        skirt.path,
        Paint()
          ..shader = Gradient.linear(skirt.peak, Offset(skirt.peak.dx, skirt.left.dy + skirt.sag), const [
            Color(0xFF0E1A3A),
            Color(0xFF1B2F5E),
          ]),
      );
      canvas.drawPath(
        skirt.snow(_random, spruce.height * 0.05),
        Paint()
          ..shader = Gradient.linear(skirt.peak, Offset(skirt.peak.dx, skirt.left.dy + skirt.sag), const [
            Palette.snowShade,
            Palette.snow,
          ]),
      );
    }
  }

  /// Holes pricked along the edge of the front sheet, as in a paper lantern.
  void _paintPinholes(Canvas canvas) {
    final hole = Paint()..color = Palette.gold.withValues(alpha: 0.55);
    for (var x = 8.0; x < width; x += 9) {
      canvas.drawCircle(Offset(x, _front(x) + 4), 0.75, hole);
    }
  }

  /// Finer holes that follow a hill [below] its edge.
  void _paintContour(Canvas canvas, double Function(double x) ridge, double below, double alpha) {
    final hole = Paint()..shader = _light(alpha);
    for (var x = 4.0; x < width; x += 8) {
      canvas.drawCircle(Offset(x, ridge(x) + below), 0.7, hole);
    }
  }
}
