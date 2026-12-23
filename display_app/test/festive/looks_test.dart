import 'dart:ui';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/look.dart';
import 'package:mirrorial_display/festive/looks/night_village/night_village.dart';
import 'package:mirrorial_display/festive/looks/paper_lantern/paper_lantern.dart';
import 'package:mirrorial_display/festive/tree_glow.dart';

/// What the mirror expects of every look.
const _mirror = Size(1080, 1920), _strip = Size(1080, 240);

/// The brightness of each point, 0 to 255, on black glass.
typedef Glass = ({Uint8List light, int width});

Future<Glass> drawn(Size size, void Function(Canvas canvas) paint) async {
  final recorder = PictureRecorder();
  final canvas = Canvas(recorder)..drawColor(const Color(0xFF000000), BlendMode.src);
  paint(canvas);
  final picture = recorder.endRecording();
  final image = await picture.toImage(size.width.round(), size.height.round());
  final bytes = (await image.toByteData())!;
  image.dispose();
  picture.dispose();
  final light = Uint8List(bytes.lengthInBytes ~/ 4);
  for (var i = 0; i < light.length; i++) {
    light[i] = [for (var channel = 0; channel < 3; channel++) bytes.getUint8(4 * i + channel)].reduce((a, b) => a > b ? a : b);
  }
  return (light: light, width: size.width.round());
}

/// The light in a place, all points together.
int lightIn(Glass glass, Rect place) {
  var sum = 0;
  for (var y = place.top.round(); y < place.bottom.round(); y++) {
    for (var x = place.left.round(); x < place.right.round(); x++) {
      sum += glass.light[y * glass.width + x];
    }
  }
  return sum;
}

/// The points of a place that shine as only a lamp does.
int shining(Glass glass, Rect place) {
  var points = 0;
  for (var y = place.top.round(); y < place.bottom.round(); y++) {
    for (var x = place.left.round(); x < place.right.round(); x++) {
      if (glass.light[y * glass.width + x] > 225) points += 1;
    }
  }
  return points;
}

/// Counts what is drawn instead of drawing it. Any call that is dear on a small graphics chip fails the test.
class CountingCanvas implements Canvas {
  int calls = 0;
  double pixels = 0;

  void _count(double pixels) {
    calls += 1;
    this.pixels += pixels;
  }

  @override
  void drawImage(Image image, Offset offset, Paint paint) => _count(1.0 * image.width * image.height);

  @override
  void drawImageRect(Image image, Rect src, Rect dst, Paint paint) => _count(dst.width * dst.height);

  @override
  void drawRawAtlas(Image atlas, Float32List transforms, Float32List rects, Int32List? colors, BlendMode? blendMode, Rect? cullRect, Paint paint) {
    var pixels = 0.0;
    for (var at = 0; at < rects.length; at += 4) {
      final scaleSquared = transforms[at] * transforms[at] + transforms[at + 1] * transforms[at + 1];
      pixels += scaleSquared * (rects[at + 2] - rects[at]) * (rects[at + 3] - rects[at + 1]);
    }
    _count(pixels);
  }

  @override
  void save() {}

  @override
  void restore() {}

  @override
  void translate(double dx, double dy) {}

  @override
  void rotate(double radians) {}

  @override
  dynamic noSuchMethod(Invocation invocation) => fail('unexpected ${invocation.memberName}');
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  for (final (name, create) in <(String, ChristmasLook Function())>[('night village', NightVillage.new), ('paper lantern', PaperLantern.new)]) {
    group(name, () {
      late ChristmasLook look;
      setUp(() => look = create());
      tearDown(() => look.dispose());

      test('appears slowly: nothing at first, half of its light in the middle', () async {
        final parts = {
          _strip: look.paintScene,
          _mirror: look.paintSnow,
          const Size(1080, 56): look.paintLights,
        };
        for (final MapEntry(key: size, value: paint) in parts.entries) {
          final [none, half, all] = [
            for (final shown in [0.0, 0.5, 1.0]) lightIn(await drawn(size, (canvas) => paint(canvas, size, 3, shown: shown)), Offset.zero & size),
          ];
          expect(none, 0);
          expect(all, greaterThan(10000));
          expect(half / all, closeTo(0.5, 0.1), reason: '$size');
        }
      });

      group('the tree of Christmas Eve', () {
        // Most of the tree of both looks is in here without the snowman beside it, and all of its star.
        const tree = Rect.fromLTRB(730, 55, 880, 238), star = Rect.fromLTRB(690, 0, 880, 55);
        const lower = Rect.fromLTRB(640, 160, 880, 200), upper = Rect.fromLTRB(640, 60, 880, 100), village = Rect.fromLTRB(150, 0, 400, 240);
        Future<Glass> scene(TreeGlow glow) => drawn(_strip, (canvas) => look.paintScene(canvas, _strip, 3, tree: glow));

        test('is dark all day, its star too, and the rest is as ever', () async {
          final [dark, lit] = [await scene(TreeGlow.dark), await scene(TreeGlow.lit)];
          expect([shining(dark, star), shining(dark, tree)], [0, 0]);
          expect(shining(lit, star), greaterThan(100));
          expect(shining(lit, tree), greaterThan(100));
          expect(lightIn(dark, tree), greaterThan(100000), reason: 'it can still be seen');
          expect(lightIn(dark, village) / lightIn(lit, village), closeTo(1, 0.05));
        });

        test('lights up from below', () async {
          final [dark, half, lit] = [await scene(TreeGlow.dark), await scene(const TreeGlow(lamps: 0.5, star: 0)), await scene(TreeGlow.lit)];
          expect(lightIn(half, lower) / lightIn(lit, lower), closeTo(1, 0.05));
          expect(lightIn(half, upper) / lightIn(dark, upper), closeTo(1, 0.05));
        });

        test('goes over from dark to lit without a jump', () async {
          Future<int> jump(TreeGlow from, TreeGlow to) async {
            final [before, after] = [await scene(from), await scene(to)];
            return [for (var i = 0; i < before.light.length; i++) (before.light[i] - after.light[i]).abs()].reduce((a, b) => a > b ? a : b);
          }

          expect(await jump(TreeGlow.dark, const TreeGlow(lamps: 0.0001, star: 0)), lessThan(8));
          expect(await jump(const TreeGlow(lamps: 1, star: 0.9999), TreeGlow.lit), lessThan(8));
        });

        test('needs no picture more when it is lit', () async {
          final open = <Image>{};
          Image.onCreate = open.add;
          Image.onDispose = open.remove;
          addTearDown(() => Image.onCreate = Image.onDispose = null);
          void paint(TreeGlow glow) => look.paintScene(Canvas(PictureRecorder()), _strip, 3, tree: glow);
          paint(TreeGlow.lit);
          final everyDay = {...open};
          paint(TreeGlow.dark);
          final onTheEve = {...open};
          expect(onTheEve.length, greaterThan(everyDay.length));
          paint(const TreeGlow(lamps: 0.3, star: 0));
          paint(const TreeGlow(lamps: 1, star: 0.5));
          expect(open, onTheEve, reason: 'nothing is drawn anew in the moment itself');
          paint(TreeGlow.lit);
          expect(open, everyDay);
          look.dispose();
          expect(open, isEmpty);
        });
      });

      test('the greeting is written from left to right, stays in its place and can be read in both languages', () async {
        const size = Size(780, 150), around = Size(980, 350), place = Rect.fromLTWH(100, 100, 780, 150);
        Future<Glass> greeting(String text, double written) => drawn(around, (canvas) {
              canvas.translate(100, 100);
              look.paintGreeting(canvas, size, 3, text, written: written);
            });
        final all = Offset.zero & around;
        for (final text in ['Frohe Weihnachten', 'Merry Christmas']) {
          final [none, some, whole] = [for (final written in [0.0, 0.4, 1.0]) await greeting(text, written)];
          expect(lightIn(none, all), 0);
          expect(lightIn(some, Rect.fromLTRB(place.center.dx + 60, 0, around.width, around.height)), 0);
          expect(lightIn(some, all) / lightIn(whole, all), inInclusiveRange(0.2, 0.6));
          expect(lightIn(whole, place), lightIn(whole, all));
          expect(whole.light.where((light) => light > 200).length, greaterThan(5000), reason: 'it is bright enough to read');
        }
        expect((await greeting('Frohe Weihnachten', 1)).light, isNot((await greeting('Merry Christmas', 1)).light));
      });

      test('a picture of Christmas Eve is a few calls that touch less than half of the screen, without a layer or a blur', () {
        const place = Size(864, 166);
        void paint(Canvas canvas, TreeGlow tree, double written) {
          look.paintScene(canvas, _strip, 3, tree: tree);
          look.paintSnow(canvas, _mirror, 3);
          look.paintGreeting(canvas, place, 3, 'Frohe Weihnachten', written: written);
          look.paintLights(canvas, const Size(1080, 56), 3);
        }

        paint(Canvas(PictureRecorder()), TreeGlow.dark, 0);
        for (final (moment, tree, written) in [
          ('by day', TreeGlow.dark, 0.0),
          ('the lamps', const TreeGlow(lamps: 0.5, star: 0), 0.0),
          ('the greeting', TreeGlow.lit, 0.5),
          ('all evening', TreeGlow.lit, 1.0),
        ]) {
          final canvas = CountingCanvas();
          paint(canvas, tree, written);
          final share = canvas.pixels / (_mirror.width * _mirror.height);
          debugPrint('$name, $moment: ${canvas.calls} draw calls, ${(100 * share).round()} % of the pixels of the screen');
          expect(share, lessThan(0.5), reason: moment);
          expect(canvas.calls, lessThan(20), reason: moment);
        }
      });

      test('no flake is on a word or right beside it, and it snows as before everywhere else', () async {
        const words = [Rect.fromLTRB(100, 200, 700, 260), Rect.fromLTRB(300, 900, 900, 1300)];
        var near = 0, away = 0, before = 0;
        for (var seconds = 0.0; seconds < 40; seconds += 4) {
          final snow = await drawn(_mirror, (canvas) => look.paintSnow(canvas, _mirror, seconds, words: words));
          final all = await drawn(_mirror, (canvas) => look.paintSnow(canvas, _mirror, seconds));
          for (final word in words) {
            near += lightIn(snow, word.inflate(3));
            before += lightIn(all, word.inflate(3));
          }
          const field = Rect.fromLTRB(0, 1400, 1080, 1920);
          expect(lightIn(snow, field), lightIn(all, field));
          away += lightIn(snow, field);
        }
        expect(before, greaterThan(5000), reason: 'there would be some');
        expect(near / before, lessThan(0.01));
        expect(away, greaterThan(5000));
      });
    });
  }
}
