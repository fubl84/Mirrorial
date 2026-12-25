import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter/painting.dart' show PaintingBinding, TextAlign, TextBaseline, TextPainter, TextScaler, TextSpan, TextStyle;

import '../sprites.dart';
import '../words.dart';
import 'countdown.dart';
import 'guests.dart';
import 'heap.dart';
import 'line.dart';
import 'presents.dart';
import 'visits.dart';

/// The room for the presents: the clock with the words on it, or a shelf that the mirror has free.
typedef TableRoom = ({Size mirror, Rect? clock, double top, Rect? shelf});

/// The styles of the line, as the clock has them.
typedef LineStyles = ({TextStyle whose, TextStyle when});

/// The presents, their guests, and the line above them.
///
/// Every drawing is made once and kept until [dispose] or until the room changes. A picture is one call for the presents and one
/// for the line, and two or three more while a guest is there.
class PartyTable {
  PartyTable() {
    PaintingBinding.instance.systemFonts.addListener(_forgetLine);
  }

  TableRoom? _room;
  List<Shelf> _shelves = const [];
  double _measured = double.negativeInfinity;

  Heap? _heap;

  /// When each present comes, and from when on it stands there. The calendar is slow, and nothing of this changes from one picture
  /// to the next.
  (Countdown, int)? _expected;
  List<({int day, int? number})> _arrivals = const [];
  List<DateTime> _standsFrom = const [];

  SpriteSheet<Object>? _things;
  SpriteBatch? _batch;

  (Line?, LineStyles)? _written;
  SpriteSheet<int>? _words;
  List<Rect> _wordPlaces = const [];
  final SpriteBatch _wordBatch = SpriteBatch(2);

  /// Where the line stands, so that no snowflake falls through it.
  List<Rect> get line => _wordPlaces;

  /// All of the room for the presents with the line above them.
  List<Rect> get rooms => [for (final shelf in _shelves) shelf.room];

  /// Where the presents will be in the end.
  List<Rect> get presents => [for (final standing in _heap?.presents ?? const <Standing>[]) (standing.present.bounds * _heap!.scale).shift(standing.foot)];

  /// Whether the clock leaves room for presents. Null as long as nothing was measured.
  bool? hasRoom;

  static const _fromWords = 22.0, _nearWords = 9.0, _fromFrame = 20.0, _least = Size(108, 78), _leastAlone = 210.0;

  /// The free rooms beside the words of a clock, at most two, from left to right. They are as high as the clock, and the presents
  /// stand on its frame.
  static List<Rect> roomsBeside(Rect clock, double top, List<Rect> words) {
    final low = clock.bottom - 1, high = math.max(clock.top + 10, top);
    if (low - high < _least.height) return const [];
    final taken = [for (final word in words) if (word.overlaps(clock) && !word.isEmpty) word]..sort((a, b) => a.left.compareTo(b.left));
    final rooms = <Rect>[];
    var left = clock.left + _fromFrame;
    void addUpTo(double right) {
      if (right - left >= _least.width) rooms.add(Rect.fromLTRB(left, high, right, low));
    }

    for (final word in taken) {
      addUpTo(word.left - _fromWords);
      left = math.max(left, word.right + _fromWords);
    }
    addUpTo(clock.right - _fromFrame);
    // One room alone has to hold the whole line and more than one present.
    if (rooms.length == 1 && rooms.single.width < _leastAlone) return const [];
    rooms.sort((a, b) => b.width.compareTo(a.width));
    return rooms.take(2).toList()..sort((a, b) => a.left.compareTo(b.left));
  }

  /// Looks where the words are. The presents stay where they are while the minutes pass, unless a word comes too near.
  void _measure(TableRoom room, WordPlaces places, double seconds) {
    if (room == _room && seconds - _measured < 2 && seconds >= _measured) return;
    _measured = seconds;
    final isSame = room == _room;
    _room = room;
    final List<Rect> rooms;
    if (room.shelf case final shelf?) {
      rooms = [Rect.fromLTRB(shelf.left, shelf.top, shelf.right, math.min(shelf.bottom, room.mirror.height - 8))];
    } else if (room.clock case final clock?) {
      final words = places.at(seconds);
      if (isSame && _shelves.isNotEmpty && !_shelves.any((shelf) => words.any((word) => word.overlaps(shelf.room.inflate(_nearWords))))) return;
      rooms = roomsBeside(clock, room.top, places.allDayAt(clock));
    } else {
      rooms = const [];
    }
    hasRoom = rooms.isNotEmpty;
    final middle = room.clock?.center.dx ?? room.mirror.width / 2;
    _shelves = [for (final place in rooms) (room: place, side: place.center.dx < middle || rooms.length == 1 ? 1.0 : -1.0)];
    _heap = null;
    _forgetLine();
  }

  void _forgetLine() => _written = null;

  /// Writes the line, if there is one, and gives the presents what is left below it.
  void _write(Line? line, LineStyles styles) {
    if (_written == (line, styles)) return;
    _written = (line, styles);
    _words?.dispose();
    _words = null;
    _wordPlaces = const [];
    if (_shelves.isEmpty) return;
    final painters = <TextPainter>[], places = <Offset>[];
    void write(TextPainter painter, Rect room, {double below = 0, double? left}) {
      painters.add(painter);
      places.add(Offset((left ?? room.center.dx - painter.width / 2).roundToDouble(), room.top.roundToDouble() + below));
    }

    final whose = TextSpan(text: line?.whose, style: styles.whose), when = TextSpan(text: line?.when, style: styles.when);
    if (line == null) {
      // The presents have all of the room.
    } else if (_shelves.length > 1) {
      final first = _shelves.first.room, last = _shelves.last.room;
      write(_fitted(whose, first.width, height: first.height - _leastPresents), first);
      write(_fitted(when, last.width, lines: 1), last);
    } else {
      final room = _shelves.single.room;
      final both = _fitted(TextSpan(children: [whose, const TextSpan(text: ' '), when]), room.width, lines: 1);
      if (!both.didExceedMaxLines) {
        write(both, room);
      } else {
        // A name may be cut off, the day never. On a low shelf there is only room for one line above the presents.
        both.dispose();
        final day = _fitted(when, room.width, lines: 1), name = _fitted(whose, room.width, height: room.height - _leastPresents - day.height);
        if (name.height + day.height + _leastPresents <= room.height) {
          write(name, room);
          write(day, room, below: name.height);
        } else {
          name.dispose();
          final beside = _fitted(whose, room.width - day.width - _space, lines: 1), left = room.center.dx - (beside.width + _space + day.width) / 2;
          write(beside, room, below: _baseOf(day) - _baseOf(beside), left: left);
          write(day, room, left: left + beside.width + _space);
        }
      }
    }
    _wordPlaces = [for (final (i, painter) in painters.indexed) places[i] & painter.size];
    if (painters.isNotEmpty) {
      _words = SpriteSheet({
        for (final (i, painter) in painters.indexed) i: Sprite(Offset.zero & painter.size, (canvas) => painter.paint(canvas, Offset.zero)),
      });
    }
    for (final painter in painters) {
      painter.dispose();
    }

    final below = _wordPlaces.isEmpty ? 0.0 : _wordPlaces.map((place) => place.bottom).reduce(math.max) - _shelves.first.room.top + 4;
    final heap = Heap.on([for (final shelf in _shelves) (room: Rect.fromLTRB(shelf.room.left, shelf.room.top + below, shelf.room.right, shelf.room.bottom), side: shelf.side)]);
    if (_heap?.scale == heap.scale && _heap?.presents.length == heap.presents.length) return;
    _heap = heap;
    _things?.dispose();
    _things = SpriteSheet<Object>({
      for (final (i, standing) in heap.presents.indexed)
        i: Sprite(standing.present.bounds, (canvas) => paintPresent(canvas, standing.present, side: _shelves[standing.shelf].side)),
      for (final part in Part.values) part: part.sprite,
    }, scale: heap.scale);
    _batch = SpriteBatch(heap.presents.length * 2 + 24);
  }

  static double _baseOf(TextPainter painter) => painter.computeDistanceToActualBaseline(TextBaseline.alphabetic);

  /// What the line leaves to the presents, or they would stand in it.
  static const _leastPresents = 46.0, _space = 7.0;

  /// The words get smaller when they are long, then they take more [lines] if those have room in the [height]. In the end they are
  /// cut off.
  static TextPainter _fitted(TextSpan text, double width, {int lines = 2, double height = double.infinity}) {
    TextPainter written(double scale, int lines) =>
        TextPainter(text: text, textDirection: TextDirection.ltr, textAlign: TextAlign.center, maxLines: lines, ellipsis: '…', textScaler: TextScaler.linear(scale))..layout(maxWidth: math.max(0, width));
    for (final (scale, lines) in [(1.0, 1), (0.9, 1), (0.8, 1), if (lines > 1) (0.8, lines)]) {
      final painter = written(scale, lines);
      if (lines == 1 ? !painter.didExceedMaxLines : painter.height <= height) return painter;
      painter.dispose();
    }
    return written(0.8, 1);
  }

  /// [still] is the second that is drawn when nothing moves. [seconds] go on: a word can still come too near.
  void paint(Canvas canvas, TableRoom room, double seconds,
      {double? still, required DateTime now, required WordPlaces words, Line? line, required LineStyles styles, required Countdown countdown, Visit? visit, double shown = 1}) {
    _measure(room, words, seconds);
    _write(line, styles);
    final heap = _heap;
    if (_shelves.isEmpty || heap == null || shown == 0) return;

    if (_expected != (countdown, heap.presents.length)) {
      _expected = (countdown, heap.presents.length);
      _arrivals = countdown.arrivals(heap.presents.length);
      _standsFrom = [for (final arrival in _arrivals) countdown.standsFrom(arrival)];
    }
    final (play, stage) = visit == null ? (null, null) : _playOf(visit, countdown, now, words.at(seconds));
    final since = visit == null ? 0.0 : now.difference(visit.from).inMicroseconds / Duration.microsecondsPerSecond;
    final moment = play == null || since < 0 || since > play.seconds ? null : play.at(since);

    final batch = _batch!..clear();
    for (final i in heap.fromBack) {
      final hasLanded = stage?.number == i && (since >= play!.seconds || (moment?.hasLanded ?? false));
      if (now.isBefore(_standsFrom[i]) && !hasLanded) continue;
      final foot = heap.presents[i].foot;
      _things!.add(batch, i, foot.dx, foot.dy, turn: stage?.looksAt == i ? (moment?.tipped ?? 0) * stage!.way : 0);
      _glint(batch, heap, i, still ?? seconds);
    }
    batch.draw(canvas, _things!.image, shown: shown);

    if (moment != null) _paintVisit(canvas, moment, stage!, shown);
    final written = _words;
    if (written == null) return;
    _wordBatch.clear();
    for (final (i, place) in _wordPlaces.indexed) {
      written.add(_wordBatch, i, place.left, place.top, alpha: moment == null ? 1 : _besideGuest(place, moment, stage!));
    }
    _wordBatch.draw(canvas, written.image, shown: shown);
  }

  /// Now and then the light of the room finds a bow.
  void _glint(SpriteBatch batch, Heap heap, int i, double seconds) {
    const lasts = 1.8;
    final standing = heap.presents[i], round = 11.0 + (i * 7) % 5;
    final at = (seconds + i * 4.7) % round;
    if (at > lasts) return;
    final strength = math.sin(at / lasts * math.pi);
    final side = _shelves[standing.shelf].side;
    final present = standing.present;
    final bow = switch (present.wrap) {
      Wrap.bag => Offset(side * present.breadth * 0.3, present.lid * 0.96),
      Wrap.bonbon => Offset(side * present.width * 0.2, present.lid * 0.78),
      Wrap.pouch => Offset(side * present.width * 0.17, present.lid * 0.74),
      _ => Offset(side * present.width * (present.carries ? 0.12 : 0.2), present.lid - (present.carries ? -present.overhang : 9)),
    };
    final place = standing.foot + bow * heap.scale;
    _things!.add(batch, Part.glint, place.dx, place.dy, scale: 0.34 + 0.2 * strength, turn: 0.3 * at, alpha: strength * strength);
  }

  /// Who comes, and by which way. A guest only takes a way on which there are no words.
  (VisitPlay?, _Stage?) _playOf(Visit visit, Countdown countdown, DateTime now, List<Rect> words) {
    final heap = _heap!;
    final brings = _arrivals.indexWhere((arrival) => arrival.day == visit.day && arrival.number == visit.number);
    final seen = visit.day * countdown.visitsPerDay + visit.number;

    _Stage stageAt(int number) {
      final standing = heap.presents[number], shelf = _shelves[standing.shelf];
      final fromLeft = _shelves.length == 1 ? !_isTaken(words, _wayTo(standing.foot, shelf, true)) : shelf.side > 0;
      return _Stage(number: number, edge: fromLeft ? 0 : _room!.mirror.width, way: fromLeft ? 1 : -1, floor: shelf.room.bottom, scale: heap.scale, shelf: shelf);
    }

    Offset goalOf(_Stage stage, int number) {
      final foot = heap.presents[number].foot;
      return Offset((foot.dx - stage.edge) * stage.way, foot.dy - stage.floor) / heap.scale;
    }

    if (brings >= 0) {
      final stage = stageAt(brings), standing = heap.presents[brings];
      final goal = goalOf(stage, brings);
      final isWayFree = !_isTaken(words, _wayTo(standing.foot, stage.shelf, stage.way > 0));
      final above = Rect.fromLTRB(standing.foot.dx - 46 * heap.scale, 0, standing.foot.dx + 46 * heap.scale, stage.shelf.room.top);
      final isAirFree = !_isTaken(words, above);
      final wanted = standing.isOnTop && brings.isEven ? Guest.robin : (brings % 3 == 1 ? Guest.balloons : Guest.mouse);
      final guest = [wanted, Guest.mouse, Guest.balloons].firstWhere((guest) => guest == Guest.balloons ? isAirFree : isWayFree, orElse: () => Guest.dust);
      return (VisitPlay(guest, present: standing.present, goal: goal, ceiling: stage.floor / heap.scale), stage);
    }

    // Nothing new: somebody only has a look at the outermost present, now on the one side, now on the other.
    final there = [
      for (var i = 0; i < heap.presents.length; i++)
        if (!heap.presents[i].isOnTop && heap.presents[i].shelf == seen % _shelves.length && !now.isBefore(_standsFrom[i])) i,
    ];
    if (there.isEmpty) return (null, null);
    final stage = stageAt(there.last);
    if (_isTaken(words, _wayTo(heap.presents[there.last].foot, stage.shelf, stage.way > 0))) return (null, null);
    return (VisitPlay(Guest.mouse, goal: goalOf(stage, there.last), ceiling: 0), stage..looksAt = there.last..number = -1);
  }

  Rect _wayTo(Offset foot, Shelf shelf, bool fromLeft) =>
      fromLeft ? Rect.fromLTRB(0, shelf.room.top, foot.dx, shelf.room.bottom) : Rect.fromLTRB(foot.dx, shelf.room.top, _room!.mirror.width, shelf.room.bottom);

  static bool _isTaken(List<Rect> words, Rect way) => words.any((word) => word.overlaps(way));

  void _paintVisit(Canvas canvas, Moment moment, _Stage stage, double shown) {
    void actors(List<Actor> all) {
      for (final (:at, :facing, :parts) in all) {
        final batch = _batch!..clear();
        for (final part in parts) {
          _things!.add(batch, part.part, part.at.dx * stage.scale, part.at.dy * stage.scale, scale: part.scale, turn: part.turn, alpha: part.alpha);
        }
        drawFacing(canvas, stage.placeOf(at), stage.way * facing, () => batch.draw(canvas, _things!.image, shown: shown));
      }
    }

    actors(moment.behind);
    if (moment.present case (:final foot, :final turn, :final scale)?) {
      final batch = _batch!..clear();
      final place = stage.placeOf(foot);
      _things!.add(batch, stage.number, place.dx, place.dy, turn: turn * stage.way, scale: scale);
      batch.draw(canvas, _things!.image, shown: shown);
    }
    if (moment.strings.isNotEmpty) {
      canvas
        ..save()
        ..translate(stage.edge, stage.floor)
        ..scale(stage.way * stage.scale, stage.scale);
      final string = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 0.8
        ..color = const Color(0xFFE9D9BC).withValues(alpha: 0.75 * shown);
      for (final path in moment.strings) {
        canvas.drawPath(path, string);
      }
      canvas.restore();
    }
    actors(moment.inFront);
  }

  /// The line steps back while somebody passes it.
  double _besideGuest(Rect place, Moment moment, _Stage stage) {
    const steps = 26.0;
    var nearest = double.infinity;
    for (final bounds in _boundsOf(moment, stage)) {
      final dx = math.max(0.0, math.max(bounds.left - place.right, place.left - bounds.right));
      final dy = math.max(0.0, math.max(bounds.top - place.bottom, place.top - bounds.bottom));
      nearest = math.min(nearest, math.sqrt(dx * dx + dy * dy));
    }
    return ((nearest - 2) / steps).clamp(0.0, 1.0);
  }

  /// What a visit covers now.
  Iterable<Rect> _boundsOf(Moment moment, _Stage stage) sync* {
    for (final (:at, :facing, :parts) in [...moment.behind, ...moment.inFront]) {
      for (final (:part, at: offset, turn: _, :scale, alpha: _) in parts) {
        // Wings beat: they would make the line flicker.
        if (part == Part.robinWing || part == Part.robinFarWing || part == Part.glint) continue;
        final bounds = part.sprite.bounds.shift(-part.sprite.pivot), way = facing < 0 ? -1.0 : 1.0;
        final a = stage.placeOf(at + Offset((offset.dx + bounds.left * scale) * way, offset.dy + bounds.top * scale));
        final b = stage.placeOf(at + Offset((offset.dx + bounds.right * scale) * way, offset.dy + bounds.bottom * scale));
        yield Rect.fromPoints(a, b);
      }
    }
    if (moment.present case (:final foot, turn: _, scale: _)?) {
      yield (_heap!.presents[stage.number].present.bounds.deflate(5) * stage.scale).shift(stage.placeOf(foot));
    }
  }

  void dispose() {
    PaintingBinding.instance.systemFonts.removeListener(_forgetLine);
    _things?.dispose();
    _words?.dispose();
    _things = null;
    _words = null;
  }
}

/// Where a visit takes place: from which edge, on which floor, and which present it is about.
class _Stage {
  int number;
  int? looksAt;
  final double edge, way, floor, scale;
  final Shelf shelf;

  _Stage({required this.number, required this.edge, required this.way, required this.floor, required this.scale, required this.shelf});

  Offset placeOf(Offset at) => Offset(edge + way * at.dx * scale, floor + at.dy * scale);
}

extension on Rect {
  Rect operator *(double scale) => Rect.fromLTRB(left * scale, top * scale, right * scale, bottom * scale);
}
