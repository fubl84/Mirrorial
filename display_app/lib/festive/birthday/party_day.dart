import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter/foundation.dart';

import '../greeting.dart';
import '../sprites.dart';
import '../words.dart';
import 'birthdays.dart';
import 'decoration.dart';
import 'fireworks.dart';
import 'free_places.dart';
import 'hourly_show.dart';
import 'visits.dart';
import 'wishes.dart';

/// A module whose pages turn: the place of its content, how many seconds all pages take, and how a page comes: it slides from
/// the right, or it grows from its middle.
typedef Turning = ({Rect content, double round, double slides, double grows});

/// The mirror on the birthday: the modules that can wear something, the free room with the greeting, and what is festive already.
@immutable
class DayRoom {
  final Size mirror;
  final List<Wearer> modules;
  final List<Turning> turning;
  final Rect greeting;
  final List<Rect> taken;

  /// The greeting of Christmas Eve, which takes turns with this one. Null on other days.
  final ({Rect place, String text})? christmas;

  const DayRoom({required this.mirror, required this.modules, this.turning = const [], required this.greeting, this.taken = const [], this.christmas});

  /// Whether it is the same mirror, maybe with other modules.
  bool isLike(DayRoom other) => other.mirror == mirror && other.greeting == greeting && other.christmas == christmas && listEquals(other.taken, taken);

  @override
  bool operator ==(Object other) => other is DayRoom && isLike(other) && listEquals(other.modules, modules) && listEquals(other.turning, turning);

  @override
  int get hashCode => Object.hash(mirror, Object.hashAll(modules), greeting);
}

/// The birthday itself: every module wears something else, and the name is written in gold. What the full hour brings is in
/// [HourlyShow].
///
/// All things are on one kept sheet and one draw call. The strings of the balloons are one more, and the greeting one for each line.
class PartyDay {
  final _greeting = Greeting(candleGold);
  final _fireworks = Fireworks();

  DayRoom? _room;
  double _start = 0, _measured = double.negativeInfinity, _looked = double.negativeInfinity;

  /// When the day began on this mirror, or the greeting got other words. It is written then.
  double _began = 0;

  /// When something can be hung up: the answers of the services arrive in the first seconds.
  double _opens = 0;

  /// Where words are, and where some were in the last minutes and when. Pages turn, so a place that is free now may not be in ten
  /// seconds.
  List<Rect> _words = const [];
  final Map<Rect, double> _seen = {};
  static const _remembers = 600.0, _looksAgain = 120.0; // seconds

  List<_Shown> _worn = [];
  SpriteSheet<(Decoration, Object)>? _sheet;
  SpriteBatch _batch = SpriteBatch(0);
  final _actorBatch = SpriteBatch(8);

  List<Celebrated> _today = const [];
  (String, Rect, String?)? _wished;
  List<({Wish wish, List<Rect> covers})> _wishes = const [];
  List<Rect> _christmas = const [];
  int _now = 0;
  double _written = 0;

  /// Where the greeting is now, so that no snowflake falls through it.
  List<Rect> get greeting => [if (_written > 0 && _now < _wishes.length) ..._wishes[_now].covers];

  /// All that is written there in turn, also what is not to be seen now.
  Iterable<Rect> get _greetings => _wishes.expand((wish) => wish.covers).followedBy(_christmas);

  /// What is written there. Empty while the greeting of Christmas is.
  String get text => _now < _wishes.length ? _wishes[_now].wish.text : '';

  /// What the modules wear.
  List<Worn> get worn => [for (final one in _worn) one.worn];

  void _wish(List<Celebrated> today, String locale, Rect place, double unit, String? font, double seconds) {
    if (_wished == (locale, place, font) && listEquals(_today, today)) return;
    _wished = (locale, place, font);
    _today = today;
    _began = seconds;
    _wishes = [
      for (final wish in wishesFor(today, locale, place.size, unit, font: font))
        (wish: wish, covers: [for (final column in Greeting.measure(place.size, wish.text, crest: wish.crest, font: font).covers) column.shift(place.topLeft)]),
    ];
  }

  /// Looks whether a word has come near a decoration. That one goes, and the module gets something that has room beside it.
  void _dress(DayRoom room, WordPlaces places, double seconds, List<Rect> presents, int? age, {required bool hasExtras}) {
    if (room != _room) _enter(room, seconds);
    if (seconds - _measured >= 1) _measure(room, places, seconds, presents);
    if (seconds < _opens) return;
    final left = _worn.where((one) => one.leaves != null && seconds - one.leaves! > _Shown.goes).toList();
    final looksAround = seconds - _looked > _looksAgain || room.turning.any((page) => page.round > _looked - _start && page.round <= seconds - _start);
    if (left.isEmpty && !looksAround) return;

    final unit = room.mirror.shortestSide / 1080;
    final free = FreePlaces(Offset.zero & room.mirror, [
      ...room.taken,
      ...presents,
      for (final column in _greetings) column.inflate(9 * unit),
      for (final word in _seen.keys) word.inflate(9 * unit),
      // Nobody knows yet what the other pages show.
      for (final page in room.turning) if (seconds - _start < page.round) _sweepOf(page.content, page),
    ]);
    if (looksAround) {
      _looked = seconds;
      final best = dress(room.modules, free, unit, age: age, hasExtras: hasExtras);
      double worth(Iterable<Worn> worn) => worn.fold(0, (sum, one) => sum + one.decoration.scale);
      if (worth(best) > 1.12 * worth(worn)) {
        // What is as good as before stays where it is, so that the mirror does not flicker.
        for (final one in _worn) {
          if (!best.any((other) => other.isLike(one.worn))) one.leaves ??= seconds;
        }
      } else if (left.isEmpty) {
        return;
      }
    }
    if (_worn.any((one) => one.leaves != null && !left.contains(one))) return;
    final kept = [for (final one in _worn) if (one.leaves == null) one];
    final all = dress(room.modules, free, unit, kept: [for (final one in kept) one.worn], age: age, hasExtras: hasExtras);
    _worn = [...kept, for (final worn in all.skip(kept.length)) _Shown(worn, seconds)];
    _keepSheet();
  }

  /// A module may come or go, as the brief does. Then only what it wears goes with it.
  void _enter(DayRoom room, double seconds) {
    final before = _room;
    _room = room;
    _start = seconds;
    _looked = _measured = double.negativeInfinity;
    if (before != null && before.isLike(room)) {
      _opens = seconds + 1;
      for (final one in _worn) {
        if (!room.modules.contains(one.worn.module)) one.leaves ??= seconds;
      }
      return;
    }
    _began = seconds;
    _opens = seconds + 2;
    _seen.clear();
    _christmas = switch (room.christmas) {
      null => const [],
      (:final place, :final text) => [for (final column in Greeting.measure(place.size, text).covers) column.shift(place.topLeft)],
    };
    _worn = [];
    _keepSheet();
  }

  void _measure(DayRoom room, WordPlaces places, double seconds, List<Rect> presents) {
    _measured = seconds;
    final before = _words.toSet();
    _words = places.lines();
    final still = <Rect>[];
    for (final word in _words) {
      final page = room.turning.where((page) => page.content.overlaps(word)).firstOrNull;
      // A page that is just coming has its words somewhere else than a moment later.
      if (page != null && !before.contains(word)) continue;
      still.add(page == null ? word : _sweepOf(word, page));
    }
    for (final word in still) {
      _seen[word] = seconds;
    }
    _seen.removeWhere((_, time) => seconds - time > _remembers);
    // The greeting gets longer, too, when a name is changed on the settings page.
    final others = [for (final word in still) word.inflate(3), ...presents, ..._greetings];
    for (final one in _worn) {
      if (one.leaves == null && one.worn.decoration.covers.any((cover) => others.any(cover.overlaps))) one.leaves = seconds;
    }
  }

  /// All of the places that something on a page passes while the page comes.
  static Rect _sweepOf(Rect place, Turning page) {
    double from(double middle, double at) => middle + (at - middle) * page.grows;
    final middle = page.content.center;
    return place.expandToInclude(Rect.fromLTRB(from(middle.dx, place.left), from(middle.dy, place.top), from(middle.dx, place.right) + page.slides, from(middle.dy, place.bottom)));
  }

  void _keepSheet() {
    _sheet?.dispose();
    _sheet = _worn.isEmpty
        ? null
        : SpriteSheet({
            for (final one in _worn)
              for (final MapEntry(key: name, value: sprite) in one.worn.decoration.sprites.entries) (one.worn.decoration, name): sprite,
          });
    _batch = SpriteBatch(_worn.fold(0, (sum, one) => sum + one.worn.decoration.most));
  }

  /// [font] is that of the mirror, for a name in letters that the festive hand does not know.
  ///
  /// [presents] is where the presents stand, [ends] the end of a try-out. After [christmasFrom] the greeting of Christmas takes
  /// turns with this one, and while it snows no confetti falls. [still] is the second that is drawn when nothing moves: all is there
  /// at once, and the full hour brings nothing. [seconds] go on, because words still need their places.
  void paint(Canvas canvas, DayRoom room, double seconds,
      {double? still,
      required DateTime now,
      required WordPlaces words,
      required List<Celebrated> today,
      required String locale,
      String? font,
      List<Rect> presents = const [],
      DateTime? ends,
      DateTime? christmasFrom,
      bool isSnowing = false,
      double shown = 1}) {
    final unit = room.mirror.shortestSide / 1080;
    final place = _placeIn(room.greeting, unit);
    _wish(today, locale, place, unit, font, seconds);
    // The lights and the snow of Christmas glitter enough.
    _dress(room, words, seconds, presents, ageOf(today), hasExtras: !isSnowing);
    final moves = still == null, moment = still ?? seconds;
    final show = moves ? HourlyShow.at(now, ends: ends) : null;
    final turn = _turnAt(now, christmasFrom, moves: moves);
    _now = turn.which;
    final written = moves ? [turn.written, show?.greetingWritten ?? 1.0, (seconds - _began - 0.6) / 4.6].reduce(math.min).clamp(0.0, 1.0) : 1.0;
    _written = turn.shown * written;
    if (_now < _wishes.length) {
      final (text: text, crest: crest) = _wishes[_now].wish;
      canvas
        ..save()
        ..translate(place.left, place.top);
      _greeting.paint(canvas, place.size, moment, text, crest: crest, font: font, shown: shown * turn.shown * (show?.greetingShown ?? 1), written: written);
      canvas.restore();
    }
    if (shown == 0) return;
    if (_sheet case final sheet?) _paintWorn(canvas, sheet, moment, show, shown, strengthOf: (one) => moves ? one.shownAt(seconds) : one.leaves == null ? 1 : 0);
    if (show != null) {
      _fireworks.paint(canvas, room.greeting, show, [..._words, if (show.seconds > 9) ...greeting], shown: shown, hasConfetti: !isSnowing);
    }
  }

  void _paintWorn(Canvas canvas, SpriteSheet<(Decoration, Object)> sheet, double seconds, HourlyShow? show, double shown, {required double Function(_Shown one) strengthOf}) {
    final strings = Path();
    var held = 0.0;
    _batch.clear();
    void Function()? actor;
    var isBehind = false;
    for (final one in _worn) {
      final decoration = one.worn.decoration, strength = strengthOf(one);
      if (strength == 0) continue;
      if (one.worn.kind == Kind.balloons) {
        decoration.addStrings(strings, seconds, show);
        held = strength;
      }
      decoration.add(Props(sheet, _batch, decoration, strength), seconds, show);
      if (show == null || decoration is! CakeOnATable) continue;
      if (decoration.actorAt(show) case ((:final at, :final facing, :final parts), isBehind: final behind)?) {
        isBehind = behind;
        actor = () {
          _actorBatch.clear();
          for (final part in parts) {
            sheet.add(_actorBatch, (decoration, part.part), part.at.dx * decoration.scale, part.at.dy * decoration.scale, turn: part.turn, alpha: part.alpha * strength, rgb: decoration.tintAt(show));
          }
          drawFacing(canvas, decoration.placeOf(at), facing, () => _actorBatch.draw(canvas, sheet.image, shown: shown));
        };
      }
    }
    if (held > 0) {
      canvas.drawPath(
          strings,
          Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1 // a hairline is quick to draw
            ..color = const Color(0xFFE9D9BC).withValues(alpha: 0.7 * shown * held));
    }
    if (isBehind) actor?.call();
    _batch.draw(canvas, sheet.image, shown: shown);
    if (!isBehind) actor?.call();
  }

  /// From the evening of Christmas Eve on the greeting of Christmas is the first one, and that of the birthday comes after it.
  Turn _turnAt(DateTime now, DateTime? christmasFrom, {required bool moves}) {
    final isAlone = christmasFrom == null || now.isBefore(christmasFrom);
    final turn = isAlone ? turnAt(now, DateTime(now.year, now.month, now.day), _wishes.length) : turnAt(now, christmasFrom, 1 + _wishes.length);
    final which = isAlone ? turn.which : (turn.which == 0 ? _wishes.length : turn.which - 1);
    return (which: which, written: moves ? turn.written : 1, shown: moves ? turn.shown : 1);
  }

  /// How much of the greeting of Christmas is to be seen when it takes turns with this one. It makes room for the fireworks, too.
  ({double written, double shown}) christmasAt(DateTime now, DateTime christmasFrom, {DateTime? ends, bool moves = true}) {
    final turn = _turnAt(now, christmasFrom, moves: moves), show = moves ? HourlyShow.at(now, ends: ends) : null;
    return turn.which < _wishes.length ? (written: 0, shown: 0) : (written: math.min(turn.written, show?.greetingWritten ?? 1), shown: turn.shown * (show?.greetingShown ?? 1));
  }

  /// The greeting keeps to the middle of its room, and leaves something of it to the balloons and to the face in the mirror.
  static Rect _placeIn(Rect room, double unit) =>
      Rect.fromCenter(center: room.center - Offset(0, 0.03 * room.height), width: math.min(room.width - 32 * unit, 830 * unit), height: math.min(0.92 * room.height, 330 * unit));

  void dispose() {
    _sheet?.dispose();
    _sheet = null;
    _greeting.dispose();
    _fireworks.dispose();
  }
}

/// A decoration that has come at a time, and goes when a word needs its place.
class _Shown {
  static const comes = 1.4, goes = 0.3; // seconds

  final Worn worn;
  final double since;
  double? leaves;

  _Shown(this.worn, this.since);

  double shownAt(double seconds) {
    final goesOut = leaves == null ? 1.0 : 1 - (seconds - leaves!) / goes;
    return math.min((seconds - since) / comes, goesOut).clamp(0.0, 1.0);
  }
}
