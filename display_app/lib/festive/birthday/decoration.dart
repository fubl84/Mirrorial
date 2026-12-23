import 'dart:math' as math;
import 'dart:ui';

import '../brush.dart';
import '../sprites.dart';
import 'cake.dart';
import 'free_places.dart';
import 'guests.dart';
import 'hourly_show.dart';
import 'paper_things.dart';
import 'presents.dart';
import 'visits.dart';

/// A module that can be decorated.
typedef Wearer = ({String type, Rect place});

/// Draws the things of one decoration from the sheet of all.
class Props {
  final SpriteSheet<(Decoration, Object)> sheet;
  final SpriteBatch batch;
  final Decoration of;

  /// How far it has appeared.
  final double shown;

  const Props(this.sheet, this.batch, this.of, this.shown);

  void put(Object name, Offset at, {double scale = 1, double turn = 0, double alpha = 1, int rgb = 0xFFFFFF}) =>
      sheet.add(batch, (of, name), at.dx, at.dy, scale: scale, turn: turn, alpha: alpha * shown, rgb: rgb);
}

/// What a module wears on the birthday. It keeps to its place: with all its movements it never leaves what it [covers].
abstract class Decoration {
  List<Rect> get covers;

  /// How large its things are. The same thing in a larger place is a better one.
  double get scale;

  Map<Object, Sprite> get sprites;

  /// The most sprites of one picture.
  int get most;

  void add(Props props, double seconds, HourlyShow? show);

  /// The strings that hold something, in one path.
  void addStrings(Path strings, double seconds, HourlyShow? show) {}

  /// Who is there now and then, and whether he is behind the decoration.
  (Actor, {bool isBehind})? actorAt(HourlyShow show) => null;
}

/// All kinds, those first that need the most room. [favourite] is the type of module that wears it if it can.
enum Kind {
  cake('daily_brief'),
  balloons('calendar'),
  garland('weather'),
  streamers('module_rotator'),
  glitter('home_assistant'),
  plane('travel_time');

  final String favourite;

  const Kind(this.favourite);

  /// The decoration in a free place at a module, or null when there is none. [unit] is a pixel of a mirror 1080 wide. With
  /// another [look] the same decoration has other colours.
  Decoration? at(Wearer module, FreePlaces free, double unit, {int look = 0, int? age}) => switch (this) {
        cake => CakeOnATable.at(module.place, free, unit, age: age),
        balloons => Balloons.at(module.place, free, unit, look),
        garland => Garland.at(module.place, free, unit, look),
        streamers => Streamers.at(module.place, free, unit, look),
        glitter => Glitter.at(module.place, free, unit),
        plane => Plane.at(module.place, free, unit),
      };
}

const _papers = [
  (Paper.ruby, Paper.gold, Pattern.dots),
  (Paper.petrol, Paper.mint, Pattern.stripes),
  (Paper.honey, Paper.cream, Pattern.stars),
  (Paper.plum, Paper.gold, Pattern.hearts),
  (Paper.night, Paper.silver, Pattern.stars),
  (Paper.rose, Paper.cream, Pattern.dots),
  (Paper.emerald, Paper.mint, Pattern.checks),
];

/// Paper pennants on a cord, in bows from one hook to the next along the upper edge. Now and then a breeze goes through them.
class Garland extends Decoration {
  @override
  final double scale;
  final Rect _room;
  final int _look;
  final List<Offset> _hooks = [];
  final List<({Offset at, double turn})> _pennants = [];
  final List<({Offset at, double turn, double stretch})> _cords = [];

  static const _hook = 9.0, _sag = 22.0, _high = _hook + _sag + 47;

  static Garland? at(Rect module, FreePlaces free, double unit, int look) {
    ({double worth, double scale, double from, double to})? best;
    for (var scale = 1.32 * unit; scale > 0.55 * unit; scale -= 0.08 * unit) {
      for (final (:from, :to) in free.along(Rect.fromLTRB(module.left + 4, module.top - 6 * scale, module.right - 4, module.top + _high * scale))) {
        final wide = to - from;
        if (wide < 190 * scale) continue;
        final worth = math.min(wide, 900 * unit) * math.pow(scale / unit, 1.6);
        if (best == null || worth > best.worth) best = (worth: worth, scale: scale, from: from, to: to);
      }
    }
    if (best == null) return null;
    return Garland._(best.scale, Rect.fromLTRB(best.from, module.top - 6 * best.scale, best.to, module.top + _high * best.scale), look);
  }

  Garland._(this.scale, this._room, this._look) {
    final from = _room.left + 20 * scale, to = _room.right - 20 * scale, top = _room.top + (6 + _hook) * scale;
    final bows = math.max(1, ((to - from) / (300 * scale)).round());
    Offset on(double a, double b, double t) => Offset(mix(a, b, t), top + _sag * scale * 4 * t * (1 - t));
    for (var i = 0; i < bows; i++) {
      final a = mix(from, to, i / bows), b = mix(from, to, (i + 1) / bows);
      _hooks.add(Offset(a, top));
      final pieces = ((b - a) / (cordLength * scale)).ceil(), count = ((b - a) / (38 * scale)).floor();
      for (var piece = 0; piece < pieces; piece++) {
        final start = on(a, b, piece / pieces), way = on(a, b, (piece + 1) / pieces) - start;
        _cords.add((at: start, turn: way.direction, stretch: way.distance / (cordLength * scale)));
      }
      for (var pennant = 0; pennant < count; pennant++) {
        final t = (pennant + 0.5) / count, slope = on(a, b, t + 0.01) - on(a, b, t - 0.01);
        _pennants.add((at: on(a, b, t), turn: 0.7 * slope.direction));
      }
    }
    _hooks.add(Offset(to, top));
  }

  @override
  List<Rect> get covers => [_room];

  @override
  int get most => _hooks.length + _pennants.length + _cords.length;

  @override
  Map<Object, Sprite> get sprites => {
        for (final (i, (paper, print, pattern)) in _papers.indexed) i: pennant(paper, print, pattern).times(scale),
        'cord': cord.times(scale),
        'bow': bow(_look.isEven ? Paper.gold : Paper.coral, size: 13).times(scale),
      };

  @override
  void add(Props props, double seconds, HourlyShow? show) {
    for (final (:at, :turn, :stretch) in _cords) {
      props.put('cord', at, turn: turn, scale: stretch);
    }
    final breeze = _room.left - 300 + (seconds * 230) % 4600;
    final wind = show?.wind ?? 0;
    for (final (i, (:at, :turn)) in _pennants.indexed) {
      final moves = 0.022 + 0.11 * bell(at.dx - breeze, 130) + 0.12 * wind;
      props.put((i + 3 * _look) % _papers.length, at, turn: turn + moves * math.sin(seconds * (wind > 0 ? 9 : 4.2) - at.dx * 0.022));
    }
    for (final hook in _hooks) {
      props.put('bow', hook);
    }
  }
}

/// Bunches of balloons that are tied to the upper edge at its corners, and rise above it. Without room there they rise from
/// the lower edge.
class Balloons extends Decoration {
  @override
  final double scale;
  final List<({Offset tie, Rect room, bool isLarge})> _bunches;
  final int _look;

  /// How far each balloon leans, how long its string is, and which one it is. The first ones are behind the others.
  static const _large = [(-0.30, 88.0, 0), (0.24, 92.0, 1), (-0.56, 62.0, 2), (0.54, 64.0, 3), (-0.03, 60.0, 4)];
  static const _small = [(-0.62, 34.0, 2), (0.60, 36.0, 3), (-0.02, 44.0, 4)];
  static const _colours = [Color(0xFF7D49C8), Color(0xFF2F62D8), Color(0xFFD9264A), Color(0xFFF0A02A), Color(0xFF159AA6)];
  static const _largeRoom = Size(118, 148), _smallRoom = Size(86, 98);

  static Balloons? at(Rect module, FreePlaces free, double unit, int look) {
    for (final edge in [module.top, module.bottom - 8 * unit]) {
      // A bunch at each corner is better than a larger one alone.
      for (final (most, least, corners) in [(1.75, 0.78, 2), (1.75, 0.72, 1)]) {
        for (var scale = most * unit; scale >= least * unit; scale -= 0.06 * unit) {
          for (final isLarge in const [true, false]) {
            if (isLarge && scale < 1.0 * unit) continue;
            final size = (isLarge ? _largeRoom : _smallRoom) * scale, tie = edge - 4 * scale; // the bow sits on the edge
            final bunches = [
              for (final left in [module.right - size.width - 2, module.left + 2])
                (tie: Offset(left + size.width / 2, tie), room: Rect.fromLTWH(left, tie + 9 * scale - size.height, size.width, size.height), isLarge: isLarge),
            ].where((bunch) => _coversOf(bunch, scale).every(free.isFree)).toList();
            if (bunches.length < corners || size.width * bunches.length > module.width) continue;
            return Balloons._(scale, bunches, look);
          }
        }
      }
    }
    return null;
  }

  /// The strings run together, so there is room below the balloons.
  static List<Rect> _coversOf(({Offset tie, Rect room, bool isLarge}) bunch, double scale) => [
        Rect.fromLTRB(bunch.room.left, bunch.room.top, bunch.room.right, bunch.tie.dy - 24 * scale),
        Rect.fromLTRB(bunch.tie.dx - 14 * scale, bunch.tie.dy - 24 * scale, bunch.tie.dx + 14 * scale, bunch.room.bottom),
      ];

  Balloons._(this.scale, this._bunches, this._look);

  @override
  List<Rect> get covers => [for (final bunch in _bunches) ..._coversOf(bunch, scale)];

  @override
  int get most => 6 * _bunches.length;

  @override
  Map<Object, Sprite> get sprites => {
        for (final (i, colour) in _colours.indexed) i: Sprite(const Rect.fromLTRB(-17, -44, 17, 2), (canvas) => paintBalloon(canvas, colour)).times(scale),
        'bow': bow(_look.isEven ? Paper.gold : Paper.silver, size: 9).times(scale),
      };

  /// The knots of all balloons of a bunch, from the back to the front.
  Iterable<({Offset at, double turn, int which})> _knots(int bunch, double seconds, HourlyShow? show) sync* {
    final (:tie, room: _, :isLarge) = _bunches[bunch];
    final wind = show?.wind ?? 0;
    for (final (i, (lean, length, which)) in (isLarge ? _large : _small).indexed) {
      final sway = 0.045 * math.sin(seconds * 0.8 + i * 1.7 + bunch * 2.4) + 0.03 * wind * math.sin(seconds * 5 + i);
      final turn = lean * 0.92 + sway;
      yield (at: tie + Offset(math.sin(turn), -math.cos(turn)) * (length + 1.5 * math.sin(seconds * 0.6 + i * 2.1)) * scale, turn: turn * 0.55 + sway, which: which);
    }
  }

  @override
  void add(Props props, double seconds, HourlyShow? show) {
    for (final (i, bunch) in _bunches.indexed) {
      for (final (:at, :turn, :which) in _knots(i, seconds, show)) {
        props.put((which + 2 * (_look + i)) % _colours.length, at, turn: turn);
      }
      props.put('bow', bunch.tie);
    }
  }

  @override
  void addStrings(Path strings, double seconds, HourlyShow? show) {
    for (final (i, bunch) in _bunches.indexed) {
      for (final (:at, :turn, which: _) in _knots(i, seconds, show)) {
        final straight = Offset.lerp(bunch.tie, at, 0.5)!;
        strings
          ..moveTo(bunch.tie.dx, bunch.tie.dy)
          ..quadraticBezierTo(straight.dx - 10 * turn * scale, straight.dy, at.dx, at.dy);
      }
    }
  }
}

typedef _Strewn = ({Offset at, Bit bit, Color paper, double turn, double size});

/// Many small things that lie still, together on a few pictures without much empty room around them.
class _Baked {
  static const _long = 60.0; // a longer one has more empty room in a corner

  final List<Rect> patches = [];
  final List<List<int>> _things = [];
  final List<Offset> _places;

  /// [reach] is how far a thing reaches from its place.
  _Baked(Iterable<Offset> places, Size Function(int i) reach) : _places = places.toList() {
    final patchOf = <(int, int), int>{};
    for (final (i, at) in _places.indexed) {
      final covers = Rect.fromCenter(center: at, width: 2 * reach(i).width, height: 2 * reach(i).height);
      final patch = patchOf.putIfAbsent(((at.dx / _long).floor(), (at.dy / _long).floor()), () {
        patches.add(covers);
        _things.add([]);
        return patches.length - 1;
      });
      patches[patch] = patches[patch].expandToInclude(covers);
      _things[patch].add(i);
    }
  }

  /// [paint] draws a thing at 0, 0.
  Map<Object, Sprite> sprites(String name, void Function(Canvas canvas, int i) paint) => {
        for (final (patch, place) in patches.indexed)
          (name, patch): Sprite(place, pivot: place.topLeft, (canvas) {
            for (final i in _things[patch]) {
              canvas
                ..save()
                ..translate(_places[i].dx, _places[i].dy);
              paint(canvas, i);
              canvas.restore();
            }
          }),
      };

  void add(Props props, String name, {double alpha = 1}) {
    for (final (patch, place) in patches.indexed) {
      props.put((name, patch), place.topLeft, alpha: alpha);
    }
  }
}

/// Paper streamers over the upper corners, and confetti that lies on the upper edge.
class Streamers extends Decoration {
  @override
  final double scale;
  final List<({Offset at, int which, double length, Rect room})> _hanging;
  final List<({Offset at, int which, Rect room})> _lying;
  final List<_Strewn> _bits;
  late final _Baked _confetti = _Baked(_bits.map((bit) => bit.at), (i) => reachOf(_bits[i].bit, _bits[i].turn) * (scale * _bits[i].size) + const Offset(1, 1));
  final int _look;

  static const _colours = [Paper.ruby, Paper.honey, Paper.petrol, Paper.plum, Paper.coral, Paper.sky];

  static Streamers? at(Rect module, FreePlaces free, double unit, int look) {
    for (final scale in [1.1 * unit, 0.95 * unit, 0.82 * unit, 0.7 * unit]) {
      final half = streamerHalf * scale;
      final hanging = <({Offset at, int which, double length, Rect room})>[];
      final lying = <({Offset at, int which, Rect room})>[];
      for (final isLeft in const [true, false]) {
        final edge = isLeft ? module.left : module.right, inwards = isLeft ? 1 : -1, which = (isLeft ? 0 : 3) + look;
        for (final length in [math.min(230.0, module.height * 0.82 / scale), 150.0, 96.0]) {
          if (length * scale > module.height * 0.86) continue;
          // They hang in front of the frame, beside what is in the module.
          final pieces = free.along(Rect.fromLTRB(edge - (isLeft ? 14 : 26) * unit, module.top - 5 * scale, edge + (isLeft ? 26 : 14) * unit, module.top + (length + 11) * scale));
          final piece = pieces.isEmpty ? null : (isLeft ? pieces.first : pieces.last);
          if (piece == null || piece.to - piece.from < 2 * half || (isLeft ? piece.from > edge + 6 : piece.to < edge - 6)) continue;
          final outer = isLeft ? piece.from + half : piece.to - half, second = math.min(piece.to - piece.from - 2 * half, 18 * scale);
          for (final (i, (x, share)) in [(outer, 1.0), if (second > 12 * scale) (outer + inwards * second, 0.62)].indexed) {
            hanging.add((at: Offset(x, module.top - 1), which: (which + i) % _colours.length, length: length * share, room: Rect.fromLTRB(x - half, module.top - 5 * scale, x + half, module.top + (length * share + 11) * scale)));
          }
          // The outer one comes from the edge, where the rest of it lies in loops.
          final loops = Offset(isLeft ? outer - 2 * scale : outer - (_loops + 1) * scale, module.top + 1);
          final room = Rect.fromLTWH(loops.dx - 5 * scale, module.top - 30 * scale, (_loops + 14) * scale, 33 * scale);
          if (free.isFree(room)) lying.add((at: loops, which: which % _colours.length, room: room));
          break;
        }
      }
      if (hanging.isEmpty) continue;
      return Streamers._(scale, hanging, lying, _strewn(module, free.without([for (final loop in lying) loop.room]), scale, look), look);
    }
    return null;
  }

  static const _loops = 17.0 * 4;

  /// Confetti lies where it fell: much of it near the corners, less between them, and only a little on top of each other.
  static List<_Strewn> _strewn(Rect module, FreePlaces free, double scale, int look) {
    final dice = math.Random(11 + look);
    final bits = <_Strewn>[];
    for (var x = module.left + 22; x < module.right - 22; x += (3 + 7 * dice.nextDouble()) * scale) {
      final part = (x - module.left) / module.width;
      final heap = 0.12 + 0.88 * (bell(part - 0.15, 0.06) + bell(part - 0.84, 0.07) + 0.7 * bell(part - 0.55, 0.05));
      if (dice.nextDouble() > heap) continue;
      final up = dice.nextDouble() * dice.nextDouble() * 6 * math.min(1, heap);
      final at = Offset(x, module.top - (1.2 + up) * scale);
      if (!free.isFree(Rect.fromCenter(center: at, width: 16 * scale, height: 8 * scale))) continue;
      bits.add((at: at, bit: Bit.values[dice.nextInt(Bit.values.length)], paper: Color(confettiColours[dice.nextInt(confettiColours.length)]), turn: (dice.nextDouble() - 0.5) * 0.9, size: 0.85 + 0.4 * dice.nextDouble()));
    }
    return bits;
  }

  Streamers._(this.scale, this._hanging, this._lying, this._bits, this._look);

  @override
  List<Rect> get covers => [
        for (final streamer in _hanging) streamer.room,
        for (final loop in _lying) loop.room,
        for (final bit in _bits) Rect.fromCenter(center: bit.at, width: 14 * scale, height: 8 * scale),
      ];

  @override
  int get most => _hanging.length + _lying.length + _confetti.patches.length + _bits.length;

  @override
  Map<Object, Sprite> get sprites => {
        for (final (i, (at: _, :which, :length, room: _)) in _hanging.indexed) i: streamer(_colours[which], length, seed: i + _look).times(scale),
        for (final (i, (at: _, :which, room: _)) in _lying.indexed) 'loops$i': loops(_colours[which], 4).times(scale),
        ..._confetti.sprites('confetti', (canvas, i) {
          canvas
            ..rotate(_bits[i].turn)
            ..scale(scale * _bits[i].size);
          paintConfetti(canvas, _bits[i].bit, _bits[i].paper);
        }),
        Part.glint: Part.glint.sprite,
      };

  @override
  void add(Props props, double seconds, HourlyShow? show) {
    _confetti.add(props, 'confetti');
    // Now and then one of them catches the light.
    for (final (i, bit) in _bits.indexed) {
      final time = (seconds + i * 3.7) % 41;
      if (time < 1.2) props.put(Part.glint, bit.at, scale: 0.34 * scale, alpha: math.sin(time / 1.2 * math.pi));
    }
    for (final (i, loop) in _lying.indexed) {
      props.put('loops$i', loop.at);
    }
    for (final (i, (:at, which: _, :length, room: _)) in _hanging.indexed) {
      props.put(i, at, turn: 1.6 / length * (math.sin(seconds * 0.7 + i * 1.9) + (show?.wind ?? 0) * math.sin(seconds * 6)));
    }
  }
}

/// Gold glitter on the frame. A light goes round and round, and the gold flashes where it is.
class Glitter extends Decoration {
  final List<({Offset at, double way, double size, double phase})> _grains = [];
  final double _around;
  @override
  final double scale;
  late final _Baked _gold = _Baked(_grains.map((grain) => grain.at), (i) => Size.square(2.4 * scale * _grains[i].size + 1));

  /// Every so many grains one can flash.
  static const _flashes = 4;

  static Glitter? at(Rect module, FreePlaces free, double unit) {
    final glitter = Glitter._(module, free, unit);
    return glitter._grains.length < 40 ? null : glitter;
  }

  Glitter._(Rect module, FreePlaces free, this.scale) : _around = 2 * (module.width + module.height) {
    final dice = math.Random(23);
    final line = (Path()..addRRect(RRect.fromRectAndRadius(module, const Radius.circular(24)))).computeMetrics().single;
    for (var way = 0.0; way < line.length; way += (2.2 + 6 * dice.nextDouble()) * scale) {
      final tangent = line.getTangentForOffset(way)!;
      final off = (dice.nextDouble() + dice.nextDouble() - 1) * 6.5 * scale;
      final at = tangent.position + Offset(-tangent.vector.dy, tangent.vector.dx) * off;
      if (free.isFree(Rect.fromCircle(center: at, radius: 5 * scale))) _grains.add((at: at, way: way, size: 0.5 + 0.8 * dice.nextDouble(), phase: dice.nextDouble()));
    }
  }

  @override
  List<Rect> get covers => [for (final grain in _grains) Rect.fromCircle(center: grain.at, radius: 5 * scale)];

  @override
  int get most => _gold.patches.length + _grains.length ~/ _flashes + 1;

  @override
  Map<Object, Sprite> get sprites => {
        ..._gold.sprites('gold', (canvas, i) {
          canvas
            ..rotate(_grains[i].phase * 6)
            ..scale(scale * _grains[i].size);
          paintGrain(canvas, 0.45 + 0.5 * _grains[i].phase);
        }),
        Part.glint: Part.glint.sprite,
      };

  @override
  void add(Props props, double seconds, HourlyShow? show) {
    _gold.add(props, 'gold');
    final light = (seconds / 24 * _around) % _around;
    for (var i = 0; i < _grains.length; i += _flashes) {
      final (:at, :way, :size, :phase) = _grains[i];
      final off = (way - light).abs(), far = math.min(off, _around - off);
      final beat = (seconds / (5 + 6 * phase) + phase * 9) % 1; // now and then it flashes by itself
      if (beat >= 0.12 && far > 300 * scale) continue;
      final flash = math.max(bell(far, 100 * scale) * (0.6 + 0.4 * math.sin(seconds * 5 + phase * 20)), beat < 0.12 ? math.sin(beat / 0.12 * math.pi) : 0.0);
      if (flash > 0.02) props.put(Part.glint, at, turn: phase, scale: (0.22 + 0.24 * size) * scale, alpha: flash);
    }
  }
}

/// A paper plane that flies along the lower edge from time to time, with a banner behind it.
class Plane extends Decoration {
  @override
  final double scale;
  final Rect _room;

  static const _pieces = 7, _long = _pieces * bannerPiece + 8, _high = 17.0;
  static const _pace = 46.0, _rest = 7.0;

  static Plane? at(Rect module, FreePlaces free, double unit) {
    for (final edge in [module.bottom, module.top]) {
      for (final scale in [1.3 * unit, 1.1 * unit, 0.9 * unit]) {
        final pieces = free.along(Rect.fromLTRB(module.left + 8, edge - _high * scale, module.right - 8, edge + _high * scale)).where((piece) => piece.to - piece.from > 2.2 * (_long + 45) * scale);
        if (pieces.isEmpty) continue;
        final longest = pieces.reduce((a, b) => a.to - a.from >= b.to - b.from ? a : b);
        return Plane._(scale, Rect.fromLTRB(longest.from, edge - _high * scale, longest.to, edge + _high * scale));
      }
    }
    return null;
  }

  Plane._(this.scale, this._room);

  @override
  List<Rect> get covers => [_room];

  @override
  int get most => _pieces + 1;

  @override
  Map<Object, Sprite> get sprites => {
        'plane': plane.times(scale),
        for (var i = 0; i < _pieces; i++) i: banner(i.isEven ? Paper.ruby : Paper.plum, isLast: i == _pieces - 1).times(scale),
      };

  @override
  void add(Props props, double seconds, HourlyShow? show) {
    final from = _room.left + _long * scale, to = _room.right - 45 * scale, flies = (to - from) / (_pace * scale);
    final time = seconds % (flies + _rest);
    if (time > flies) return;
    final alpha = math.min(1.0, math.min(time, flies - time) / 1.6);
    double up(double x) => 3.2 * scale * math.sin(x / (62 * scale));
    final x = from + time * _pace * scale;
    Offset on(double x) => Offset(x, _room.center.dy + up(x));
    props.put('plane', on(x), turn: 0.10 * math.cos(x / (62 * scale)), alpha: alpha);
    var end = on(x - 6 * scale);
    for (var i = 0; i < _pieces; i++) {
      final next = Offset(end.dx - bannerPiece * scale, on(end.dx - bannerPiece * scale).dy + 1.6 * scale * math.sin(seconds * 6 + i * 0.9) * (i + 1) / _pieces);
      props.put(i, end, turn: (end - next).direction, alpha: alpha);
      end = next;
    }
  }
}

/// The cake stands on the lower edge. At the full hour a mouse comes out from behind it, climbs on a present and blows.
class CakeOnATable extends Decoration {
  @override
  final double scale;
  final Offset _floor;
  final Rect _room;
  final bool _hasStool;
  final List<({Offset foot, String? digit, Color wax})> _candles;

  static const _stool = Present(Wrap.tin, 42, 21, Paper.petrol, Paper.gold, pattern: Pattern.dots, print: Paper.mint, carries: true);
  static const _stoolAt = Offset(-99, 1), _high = 168.0;

  static CakeOnATable? at(Rect module, FreePlaces free, double unit, {int? age}) {
    CakeOnATable? best;
    double worth(CakeOnATable cake) => cake.scale * (cake._hasStool ? 1.35 : 1); // without the mouse it is half the fun
    for (final hasStool in const [true, false]) {
      for (var scale = 1.5 * unit; scale >= 0.66 * unit; scale -= 0.04 * unit) {
        final wide = (hasStool ? 210 : 162) * scale;
        final band = Rect.fromLTRB(module.left + 10, module.bottom - 3 - _high * scale, module.right - 10, module.bottom - 2);
        if (band.top < module.top - 40 * scale) continue;
        final pieces = free.along(band).where((piece) => piece.to - piece.from >= wide).toList();
        if (pieces.isEmpty) continue;
        final piece = pieces.reduce((a, b) => b.to - b.from >= a.to - a.from ? b : a);
        // In a narrow place it stands in the middle, in a wide one it leaves the middle of the mirror free.
        final left = piece.to - wide - math.min((piece.to - piece.from - wide) / 2, 34 * scale);
        final cake = CakeOnATable._(scale, Offset(left + wide - 81 * scale, module.bottom - 6 * scale), Rect.fromLTWH(left, band.top, wide, band.height), hasStool, age);
        if (best == null || worth(cake) > worth(best)) best = cake;
        break;
      }
    }
    return best;
  }

  CakeOnATable._(this.scale, this._floor, this._room, this._hasStool, int? age) : _candles = Cake.candles(age);

  @override
  List<Rect> get covers => [_room];

  @override
  int get most => 4 + 6 * _candles.length + 10;

  @override
  Map<Object, Sprite> get sprites => {
        'lit': Cake.sprite(isLit: true).times(scale),
        'dark': Cake.sprite(isLit: false).times(scale),
        for (final (i, candle) in _candles.indexed) i: Cake.candle(candle.digit, candle.wax).times(scale),
        'flame': Cake.flame.times(scale),
        'glow': Cake.glow(_flames).times(scale),
        'smoke': Cake.smoke.times(scale),
        if (_hasStool) ...{
          'stool': Sprite(_stool.bounds, (canvas) => paintPresent(canvas, _stool)).times(scale),
          for (final part in mouse) part: part.sprite.times(scale),
        },
      };

  /// Where the light of each candle is.
  List<Offset> get _flames => [for (final candle in _candles) candle.foot + Cake.wick(candle.digit) - const Offset(0, 7)];

  static const mouse = [Part.mouseTail, Part.mouseFarArm, Part.mouseFarLeg, Part.mouseLeg, Part.mouse, Part.mouseArm];

  /// How much of the light of all candles is there.
  double _lightAt(HourlyShow? show) => show == null ? 1 : _candles.fold(0.0, (sum, candle) => sum + show.flame(_turnOf(candle.foot))) / _candles.length;

  /// The mouse is only a little darker without the candles, for it is the one to look at.
  int tintAt(HourlyShow show) => _inLight(0.62 + 0.38 * _lightAt(show));

  double _turnOf(Offset foot) => ((foot.dx + 34) / 68).clamp(0.0, 1.0);

  @override
  void add(Props props, double seconds, HourlyShow? show) {
    double burns(Offset foot) => show?.flame(_turnOf(foot)) ?? 1;
    final light = _lightAt(show);
    if (_hasStool) props.put('stool', _floor + _stoolAt * scale, rgb: _inLight(0.45 + 0.55 * light));
    if (light < 1) props.put('dark', _floor);
    props.put('lit', _floor, alpha: light);
    for (final (i, candle) in _candles.indexed) {
      props.put(i, _floor + candle.foot * scale, rgb: _inLight(light));
    }
    final wicks = [for (final candle in _candles) candle.foot + Cake.wick(candle.digit)];
    double flicker(int i) => 0.6 * math.sin(seconds * 7.3 + i * 2.1) * math.sin(seconds * 2.9 + i) + 0.4 * math.sin(seconds * 11.7 + i * 4.3);
    // Where most of the flames burn is most of the light.
    final flames = _flames, lights = [for (final candle in _candles) math.min(1.0, burns(candle.foot))], sum = lights.fold(0.0, (sum, light) => sum + light);
    if (sum > 0) {
      var middle = Offset.zero;
      for (final (i, light) in lights.indexed) {
        middle += flames[i] * (light / sum);
      }
      // Around one flame it is small.
      final all = sum / lights.length;
      props.put('glow', _floor + middle * scale, scale: mix(0.42, 0.97, all) + 0.02 * flicker(0), alpha: math.min(1, sum) * mix(0.6, 0.9, all) + 0.05 * all * (flicker(1) + flicker(2)));
    }
    for (final (i, wick) in wicks.indexed) {
      final flame = burns(_candles[i].foot), at = _floor + wick * scale;
      final lean = 0.05 * math.sin(seconds * 1.7 + i * 1.3) + 0.03 * flicker(i) + 0.95 * (show?.wind ?? 0) * (0.85 + 0.15 * math.sin(seconds * 17 + i));
      props.put('flame', at, scale: math.max(0.01, flame) * (1 + 0.08 * flicker(i)), turn: lean, alpha: math.min(1, flame * 2));
      if (show?.smoke(_turnOf(_candles[i].foot)) case final since?) {
        for (var puff = 0; puff < 4; puff++) {
          final time = since - puff * 0.16;
          if (time <= 0) break;
          props.put('smoke', at + Offset(5 * math.sin(time * 3 + i) * time + 5 * time, -15 * time) * scale, scale: 0.5 + 0.35 * time, alpha: 0.55 * math.max(0, 1 - time / 2.2) * math.min(1, time * 5));
        }
      }
    }
    if (show != null && _hasStool) _addBreath(props, show.seconds);
  }

  /// White paper stays white when it is tinted, and it is blue in the dark.
  static int _inLight(double light) {
    int channel(double dark) => (255 * mix(dark, 1, light.clamp(0.0, 1.0))).round();
    return channel(0.26) << 16 | channel(0.26) << 8 | channel(0.46);
  }

  /// The breath of the mouse goes from its nose to the flames.
  void _addBreath(Props props, double seconds) {
    for (var i = 0; i < 9; i++) {
      final time = seconds - HourlyShow.breath - i * 0.075;
      if (time < 0 || time > 0.7) continue;
      final part = time / 0.7;
      final from = _onStool + const Offset(21, -31), to = Offset(20, Cake.wick(null).dy - 90);
      props.put('smoke', _floor + (Offset.lerp(from, to, part)! + Offset(0, 5 * math.sin(i * 2.3) * part)) * scale, scale: 0.7 + 1.5 * part, alpha: math.sin(math.min(1, part + 0.15) * math.pi));
    }
  }

  static final _onStool = _stoolAt + Offset(-2, _stool.lid + 1);

  @override
  (Actor, {bool isBehind})? actorAt(HourlyShow show) {
    if (!_hasStool) return null;
    const comes = 0.3, lands = 1.15, joy = 4.3, goes = 9.2, gone = 10.0;
    final t = show.seconds;
    if (t < comes || t > gone) return null;
    // Behind the cake it is not to be seen.
    const hidden = Offset(-34, -14);
    Offset jump(double part, Offset from, Offset to, double high) => Offset.lerp(from, to, part)! - Offset(0, high * 4 * part * (1 - part));
    var at = _onStool, facing = 1.0, lean = 0.0, arm = 0.12, leg = 0.0, y = 0.0, isBehind = false;
    if (t < lands) {
      final part = (t - comes) / (lands - comes);
      at = jump(part, hidden, _onStool, 26);
      facing = -1;
      arm = -0.9;
      leg = 0.5;
      isBehind = part < 0.62;
    } else if (t < HourlyShow.breath) {
      // It turns to the candles and breathes in, as deep as it can.
      facing = ((t - lands) / 0.2).clamp(0.0, 1.0) * 2 - 1;
      final deep = ((t - 1.8) / 0.9).clamp(0.0, 1.0);
      lean = -0.20 * deep * deep * (3 - 2 * deep);
      arm = 0.12 - 0.5 * deep;
    } else if (t < joy) {
      final part = ((t - HourlyShow.breath) / 0.16).clamp(0.0, 1.0), back = ((t - 3.8) / 0.4).clamp(0.0, 1.0);
      lean = mix(mix(-0.20, 0.17, part), 0, back);
      arm = 0.35 * (1 - back);
    } else if (t < goes) {
      // Two hops for joy, then it looks at the fireworks.
      final hop = (t - joy) / 0.45;
      if (hop < 2) {
        y = -9 * 4 * (hop % 1) * (1 - hop % 1);
        arm = -1.25;
      } else {
        lean = -0.13;
        arm = -0.75 + 0.25 * math.sin(t * 4);
      }
    } else {
      final part = (t - goes) / (gone - goes);
      at = jump(part, _onStool, hidden, 24);
      arm = -0.9;
      leg = -0.5;
      isBehind = part > 0.42;
    }
    return (
      (
        at: at,
        facing: facing,
        parts: mouseParts(y: y, leg: leg, tail: 0.12 * math.sin(t * 5), arm: arm, lean: lean),
      ),
      isBehind: isBehind,
    );
  }

  /// Where the feet of an actor are on the mirror.
  Offset placeOf(Offset at) => _floor + at * scale;
}

/// Which module wears what.
typedef Worn = ({Wearer module, Kind kind, Decoration decoration});

extension Alike on Worn {
  /// Whether nobody would see a difference.
  bool isLike(Worn other) =>
      other.module == module && other.kind == kind && (other.decoration.scale - decoration.scale).abs() < 0.05 * decoration.scale && other.decoration.covers.first == decoration.covers.first;
}

/// Finds something to wear for every module, for each something else, and never on what is not free. What is [kept] stays.
/// Without [hasExtras] no module wears two things.
List<Worn> dress(List<Wearer> modules, FreePlaces free, double unit, {List<Worn> kept = const [], int? age, bool hasExtras = true}) {
  final worn = [...kept];
  var left = free.without([for (final (module: _, kind: _, :decoration) in kept) ...decoration.covers]);
  bool isBare(Wearer module) => !worn.any((one) => one.module == module);
  bool isMissing(Kind kind) => !worn.any((one) => one.kind == kind);
  void put(Wearer module, Kind kind, Decoration decoration) {
    worn.add((module: module, kind: kind, decoration: decoration));
    left = left.without(decoration.covers);
  }

  bool tryOn(Wearer module, Kind kind, {double least = 0}) {
    final decoration = kind.at(module, left, unit, look: worn.where((one) => one.kind == kind).length, age: age);
    if (decoration == null || decoration.scale < least) return false;
    put(module, kind, decoration);
    return true;
  }

  // Small balloons in the corner of a full module look lost. It only wears them when nothing else has room.
  double leastOf(Kind kind) => kind == Kind.balloons ? unit : 0;

  // The cake is the heart of the party. Where its own module leaves it no good room, it goes to the one with the best, and in the
  // end to one that wears something already.
  if (isMissing(Kind.cake)) {
    double worth(Wearer module, Decoration cake) => module.type == Kind.cake.favourite && cake.scale > 0.85 * unit ? double.infinity : cake.scale;
    for (final candidates in [modules.where(isBare).toList(), modules]) {
      final cakes = [for (final module in candidates) if (Kind.cake.at(module, left, unit, age: age) case final cake?) (module, cake)];
      if (cakes.isEmpty) continue;
      final (module, cake) = cakes.reduce((a, b) => worth(b.$1, b.$2) > worth(a.$1, a.$2) ? b : a);
      put(module, Kind.cake, cake);
      break;
    }
  }
  for (final kind in Kind.values.where(isMissing).toList()) {
    modules.where((module) => isBare(module) && module.type == kind.favourite).any((module) => tryOn(module, kind));
  }
  for (final kind in Kind.values.where(isMissing).toList()) {
    modules.where(isBare).any((module) => tryOn(module, kind, least: leastOf(kind)));
  }
  for (final module in modules.where(isBare).toList()) {
    Kind.values.where((kind) => kind != Kind.cake).any((kind) => tryOn(module, kind));
  }
  if (!hasExtras) return worn;
  // On a mirror with few modules there is something left. The largest ones wear more then, and glitter goes well with balloons.
  final largest = [...modules]..sort((a, b) => b.place.longestSide.compareTo(a.place.longestSide));
  for (final kind in const [Kind.balloons, Kind.glitter]) {
    if (!isMissing(kind) || worn.length > modules.length + 1) continue;
    final beside = [if (kind == Kind.glitter) for (final one in worn) if (one.kind == Kind.balloons) one.module];
    [...beside, ...largest].any((module) => tryOn(module, kind, least: leastOf(kind)));
  }
  return worn;
}
