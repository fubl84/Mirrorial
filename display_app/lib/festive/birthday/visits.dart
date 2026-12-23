import 'dart:math' as math;
import 'dart:ui';

import '../brush.dart';
import 'guests.dart';
import 'presents.dart';

/// How a present comes. The gold dust needs no way in: the present appears in it.
enum Guest { mouse, balloons, robin, dust }

typedef PartAt = ({Part part, Offset at, double turn, double scale, double alpha});

/// Somebody at a place, looking to the inside of the mirror with 1 and to its edge with -1.
typedef Actor = ({Offset at, double facing, List<PartAt> parts});

/// Draws somebody who stands at a place and looks to the right with a [facing] of 1, to the left with -1.
void drawFacing(Canvas canvas, Offset place, double facing, VoidCallback draw) {
  canvas
    ..save()
    ..translate(place.dx, place.dy)
    // Never as thin as a line while he turns round.
    ..scale(facing.sign * math.max(0.45, facing.abs()), 1);
  draw();
  canvas.restore();
}

/// What is to be seen at one moment of a visit, from the back to the front.
class Moment {
  final List<Actor> behind;

  /// The present on its way. Null when nobody brings one, and when it stands in its place.
  final ({Offset foot, double turn, double scale})? present;

  final List<Actor> inFront;
  final List<Path> strings;

  /// How far the present that the guest looks at is tipped.
  final double tipped;

  /// The present has come down and belongs to the others.
  final bool hasLanded;

  const Moment({this.behind = const [], this.present, this.inFront = const [], this.strings = const [], this.tipped = 0, this.hasLanded = false});
}

/// A visit from its first to its last second. All lengths are in units, x from the edge of the mirror where the guest comes in,
/// y from the shelf, up is negative.
abstract class VisitPlay {
  /// The present that comes, or null for a guest who only has a look.
  final Present? present;

  /// Where the present will stand, or the one that the guest looks at.
  final Offset goal;

  /// How far above the shelf the mirror ends.
  final double ceiling;

  const VisitPlay._(this.present, this.goal, this.ceiling);

  factory VisitPlay(Guest guest, {Present? present, required Offset goal, required double ceiling}) => switch (guest) {
        Guest.mouse => _Mouse(present, goal, ceiling),
        Guest.balloons => _Balloons(present!, goal, ceiling),
        Guest.robin => _Robin(present!, goal, ceiling),
        Guest.dust => _Dust(present!, goal, ceiling),
      };

  double get seconds;

  Moment at(double t);

  /// Small lights that fly apart where the present has come down.
  static List<Actor> _landed(double since, Offset middle) {
    if (since < 0 || since > 0.9) return const [];
    final t = since / 0.9, out = 1 - (1 - t) * (1 - t);
    return [
      (
        at: middle,
        facing: 1,
        parts: [
          for (var i = 0; i < 6; i++)
            if (-math.pi * (i + 0.5) / 6 case final angle)
              (part: Part.glint, at: Offset(math.cos(angle) * 34 * out, math.sin(angle) * 24 * out + 9 * t * t), turn: i + t, scale: 0.42 * (1 - t * 0.6), alpha: math.min(1, 3 * (1 - t))),
        ]
      ),
    ];
  }
}

double _soft(double t) => t * t * (3 - 2 * t);

/// The parts of a mouse that stands at 0, 0 and has jumped to [y], from the back to the front. Its near arm is the last one.
/// It swings its legs and its arms, and with [lean] it bends forward from its hips.
List<PartAt> mouseParts({double y = 0, double leg = 0, double tail = 0, double arm = 0, double? farArm, double lean = 0}) {
  PartAt part(Part part, Offset at, [double turn = 0]) => (part: part, at: at, turn: turn, scale: 1, alpha: 1);
  Offset bent(Offset at) => lean == 0 ? at : Offset(at.dx * math.cos(lean) - at.dy * math.sin(lean), at.dx * math.sin(lean) + at.dy * math.cos(lean));
  return [
    part(Part.mouseTail, Offset(-6, -8 + y), tail),
    part(Part.mouseFarArm, bent(const Offset(1, -21)) + Offset(0, y), (farArm ?? arm * 0.8) + lean),
    part(Part.mouseFarLeg, Offset(1.4, -9 + math.min(0, y)), leg),
    part(Part.mouseLeg, Offset(-1.2, -9 + math.min(0, y)), -leg),
    part(Part.mouse, Offset(0, y), lean),
    part(Part.mouseArm, bent(const Offset(0, -21)) + Offset(0, y), arm + lean),
  ];
}

class _Mouse extends VisitPlay {
  static const _outside = -46.0, _step = 25.0, _carried = -9.0;

  late final double _reach = (present?.breadth ?? 22) / 2 + (present == null ? 20 : 7);
  late final double _stop = goal.dx - _reach;
  late final double _in = ((_stop - _outside) / 58).clamp(1.2, 4.3), _out = ((_stop - _outside) / 88).clamp(1.0, 2.9);

  _Mouse(super.present, super.goal, super.ceiling) : super._();

  bool get _throws => goal.dy < -8;
  double get _put => present == null ? 1.2 : (_throws ? 1.0 : 0.7);
  static const _joy = 1.0, _turn = 0.24;

  @override
  double get seconds => _in + _put + _joy + _turn + _out;

  @override
  Moment at(double t) {
    final put = t - _in, joy = put - _put, turned = joy - _joy, out = turned - _turn;
    var x = _stop, y = 0.0, stride = 0.0, facing = 1.0, arm = 0.12, tipped = 0.0;
    ({Offset foot, double turn, double scale})? brought;
    if (put < 0) {
      // It slows down on the last steps.
      final rest = 1 - t / _in;
      final way = 1 - (rest < 0.16 ? rest * rest / 0.32 : rest - 0.08) / 0.92;
      x = mix(_outside, _stop, way);
      stride = math.min(1, (_stop - x) / 9);
    } else if (joy < 0) {
      final part = put / _put;
      if (present == null) {
        // It knocks at the present: what may be in there?
        tipped = 0.07 * math.sin(part * 6 * math.pi) * math.sin(part * math.pi);
        arm = 0.1 + 0.5 * math.sin(part * 6 * math.pi);
      } else if (_throws) {
        final swing = part < 0.3 ? part / 0.3 : 0.0;
        y = 2.4 * math.sin(swing * math.pi);
        arm = part < 0.3 ? 0.12 + 0.3 * math.sin(swing * math.pi) : 0.12 - 1.2 * math.sin(math.min(1, (part - 0.3) / 0.35) * math.pi / 2);
      } else {
        arm = 0.12 + 0.35 * _soft(part);
      }
    } else if (turned < 0) {
      // Two hops for joy.
      final hop = (joy / _joy * 2) % 1;
      y = -7.5 * 4 * hop * (1 - hop);
      arm = -1.25 + 0.3 * math.cos(hop * 2 * math.pi);
    } else {
      facing = out < 0 ? math.cos(turned / _turn * math.pi) : -1;
      if (out >= 0) {
        x = mix(_stop, _outside, math.min(1, out / _out));
        stride = math.min(1, out * 4);
        arm = 0.5 + 0.35 * math.sin(x / _step * 2 * math.pi);
      }
    }
    final phase = x / _step * 2 * math.pi;
    if (stride > 0) y -= 1.5 * stride * math.sin(phase).abs();

    if (present != null) {
      final hands = Offset(x + _reach, _carried + y);
      if (put < 0) {
        brought = (foot: hands, turn: 0.035 * math.sin(phase), scale: 1);
      } else if (joy < 0) {
        final part = _throws ? ((put / _put - 0.3) / 0.62).clamp(0.0, 1.0) : _soft(put / _put);
        final high = _throws ? 13 * 4 * part * (1 - part) : 0.0;
        brought = (foot: Offset(goal.dx, mix(_throws ? hands.dy : _carried, goal.dy, part) - high), turn: _throws ? 0.4 * math.sin(part * math.pi) : 0, scale: 1);
      }
    }

    final leg = 0.62 * stride * math.sin(phase);
    final tail = 0.10 * math.sin(t * 5) + 0.12 * stride * math.sin(phase + 1);
    final place = Offset(x, 0);
    final [...body, nearArm] = mouseParts(y: y, leg: leg, tail: tail, arm: arm, farArm: present != null && joy < 0 ? arm : arm * 0.8, lean: 0.02 * math.sin(phase) * stride);
    return Moment(
      behind: [(at: place, facing: facing, parts: body)],
      present: brought,
      hasLanded: present != null && joy >= 0,
      tipped: tipped,
      inFront: [
        (at: place, facing: facing, parts: [nearArm]),
        if (present != null) ...VisitPlay._landed(joy + (_throws ? 0.08 : 0), goal + Offset(0, present!.lid * 0.7)),
      ],
    );
  }
}

class _Balloons extends VisitPlay {
  static const _down = 5.0, _rest = 0.5, _up = 2.6;
  static const _bunch = [(Part.balloonPetrol, -0.42, 34.0), (Part.balloonHoney, 0.40, 36.0), (Part.balloonRuby, -0.02, 46.0)];

  _Balloons(super.present, super.goal, super.ceiling) : super._();

  @override
  double get seconds => _down + _rest + _up;

  @override
  Moment at(double t) {
    final part = math.min(1.0, t / _down);
    // It comes down faster at first, and touches the shelf softly.
    final fall = 1 - math.pow(1 - part, 1.7);
    final above = -(ceiling + goal.dy + 8);
    final sway = math.sin(t * 1.9) * 7 * math.min(1, (1 - part) * 3);
    final foot = goal + Offset(sway, mix(above, 0, fall.toDouble()));
    final free = math.max(0.0, t - _down - _rest);
    final bow = foot + Offset(0, present!.lid - 7);
    final knot = bow + Offset(5 * math.sin(free * 2.2) * free, -(24 * free + 48 * free * free));
    final strings = <Path>[];
    final parts = <PartAt>[];
    for (final (i, (balloon, lean, length)) in _bunch.indexed) {
      final turn = lean + 0.07 * math.sin(t * 1.6 + i * 1.7) - sway * 0.012 + (free > 0 ? 0.1 * lean * math.min(1, free) : 0);
      final top = knot + Offset(math.sin(turn), -math.cos(turn)) * length;
      parts.add((part: balloon, at: top, turn: turn * 0.7, scale: 0.82, alpha: 1));
      final end = free > 0 ? knot + Offset(3 * math.sin(free * 5 + i), 6.0 + 3 * i) : bow;
      strings.add(Path()
        ..moveTo(top.dx, top.dy)
        ..quadraticBezierTo(mix(top.dx, end.dx, 0.5) + 2.5 * math.sin(t * 2 + i), mix(top.dy, end.dy, 0.6), end.dx, end.dy));
    }
    return Moment(
      hasLanded: t >= _down,
      present: t < _down ? (foot: foot, turn: sway * 0.012, scale: 1) : null,
      strings: strings,
      inFront: [(at: Offset.zero, facing: 1, parts: parts), ...VisitPlay._landed(t - _down - _rest, goal + Offset(0, present!.lid * 0.7))],
    );
  }
}

class _Robin extends VisitPlay {
  static const _in = 3.4, _down = 1.0, _sit = 2.4, _out = 1.7;

  _Robin(super.present, super.goal, super.ceiling) : super._();

  @override
  double get seconds => _in + _down + _sit + _out;

  /// The bird holds the present by its bow.
  double get _hangs => -present!.lid + 11;

  @override
  Moment at(double t) {
    final down = t - _in, sit = down - _down, out = sit - _sit;
    final high = goal.dy - _hangs - 15;
    var bird = Offset(goal.dx, goal.dy - _hangs), facing = 1.0, turn = 0.0;
    if (down < 0) {
      final part = t / _in, way = 1 - (1 - part) * (1 - part) * (1 + 0.6 * part);
      bird = Offset(mix(-40, goal.dx, way), high + 5 * math.sin(part * 7) * (1 - part) - 10 * (1 - part));
      turn = -0.10 * (1 - part);
    } else if (sit < 0) {
      bird = Offset(goal.dx, mix(high, goal.dy - _hangs, _soft(down / _down)));
    } else if (out < 0) {
      // It looks to one side and to the other, and is content.
      final look = sit / _sit;
      facing = look > 0.42 ? -1 : 1;
      bird += Offset(0, 2.5 - 2.6 * _hop(look, 0.40) - 2.6 * _hop(look, 0.72));
    } else {
      final part = out / _out;
      facing = -1;
      bird = Offset(mix(goal.dx, -50, part * part), goal.dy - _hangs + 2.5 - 26 * math.sin(part * math.pi / 2));
      turn = -0.16;
    }
    final isFlying = sit < 0 || out >= 0;
    final beat = math.sin(t * 2 * math.pi * 3.75 + 0.4); // four pictures for each beat
    final wing = isFlying ? 0.25 + 0.95 * beat : 0.10;
    PartAt part(Part part, Offset at, double turn, [double scale = 1]) => (part: part, at: at, turn: turn, scale: scale, alpha: 1);
    final body = <PartAt>[
      if (isFlying) part(Part.robinFarWing, const Offset(1.4, -7.6), wing * 0.9 + 0.1),
      part(Part.robin, Offset.zero, turn),
      part(Part.robinWing, const Offset(-0.6, -7), wing, isFlying ? 1 : 0.84),
    ];
    return Moment(
      hasLanded: sit >= 0,
      present: sit < 0 ? (foot: bird + Offset(0, _hangs), turn: down < 0 ? 0.10 * math.sin(t * 3.1) * (1 - t / _in) : 0, scale: 1) : null,
      inFront: [(at: bird, facing: facing, parts: body), ...VisitPlay._landed(sit, goal + Offset(0, present!.lid * 0.7))],
    );
  }

  static double _hop(double at, double from) {
    final part = (at - from) / 0.09;
    return part <= 0 || part >= 1 ? 0 : 4 * part * (1 - part);
  }
}

class _Dust extends VisitPlay {
  static const _gather = 1.6, _grow = 0.7;

  _Dust(super.present, super.goal, super.ceiling) : super._();

  @override
  double get seconds => _gather + _grow + 1;

  @override
  Moment at(double t) {
    final grown = ((t - _gather) / _grow).clamp(0.0, 1.0);
    final middle = goal + Offset(0, present!.lid * 0.6);
    final gather = math.min(1.0, t / _gather);
    return Moment(
      hasLanded: grown == 1,
      present: grown > 0 && grown < 1 ? (foot: goal, turn: 0, scale: _soft(grown) + 0.14 * math.sin(grown * math.pi)) : null,
      inFront: [
        if (grown < 1)
          (
            at: middle,
            facing: 1,
            parts: [
              for (var i = 0; i < 9; i++)
                if (i * 2 * math.pi / 9 + 3.4 * gather case final angle)
                  (
                    part: Part.glint,
                    at: Offset(math.cos(angle) * 34, math.sin(angle) * 22) * (1 - 0.8 * _soft(gather)),
                    turn: angle,
                    scale: 0.24 + 0.2 * (i % 3) / 2,
                    alpha: math.min(1, 3 * gather) * (1 - grown),
                  ),
            ]
          ),
        ...VisitPlay._landed(t - _gather - _grow * 0.6, middle),
      ],
    );
  }
}
