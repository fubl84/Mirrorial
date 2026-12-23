import 'dart:math' as math;
import 'dart:ui';

import 'presents.dart';

/// Where presents can stand: on the lower edge of [room]. [side] is where the light comes from, 1 is right and -1 is left.
typedef Shelf = ({Rect room, double side});

/// A present in its place. [foot] is where it touches the shelf or the present below it.
typedef Standing = ({Present present, Offset foot, int shelf, bool isOnTop});

/// The presents of the days before, as they stand in the end.
class Heap {
  final double scale;

  /// In the order in which they come: first those that stand on the shelf, from the time outwards, then those on top.
  final List<Standing> presents;

  /// The numbers of the presents from the back to the front.
  final List<int> fromBack;

  const Heap._(this.scale, this.presents, this.fromBack);

  /// What stands on each other. The first four go to the first shelf.
  static const _stacks = <(Present, Present?)>[
    (
      Present(Wrap.box, 48, 33, Paper.ruby, Paper.gold, pattern: Pattern.dots, yaw: 0.38, carries: true),
      Present(Wrap.tin, 31, 24, Paper.night, Paper.silver, pattern: Pattern.stars, print: Paper.silver),
    ),
    (Present(Wrap.box, 27, 60, Paper.petrol, Paper.coral, pattern: Pattern.stripes, print: Paper.mint, yaw: -0.5), null),
    (
      Present(Wrap.tin, 46, 28, Paper.plum, Paper.gold, pattern: Pattern.stripes, print: Paper.rose, carries: true),
      Present(Wrap.pouch, 30, 37, Paper.honey, Paper.ruby, pattern: Pattern.dots, print: Paper.cream),
    ),
    (Present(Wrap.bag, 33, 41, Paper.night, Paper.gold, pattern: Pattern.stars, yaw: 0.42), null),
    (
      Present(Wrap.box, 50, 30, Paper.emerald, Paper.gold, pattern: Pattern.checks, print: Paper.mint, yaw: -0.36, carries: true),
      Present(Wrap.box, 29, 24, Paper.rose, Paper.cream, pattern: Pattern.hearts, print: Paper.cream, yaw: 0.45),
    ),
    (Present(Wrap.pouch, 40, 48, Paper.plum, Paper.gold, pattern: Pattern.stars), null),
    (
      Present(Wrap.box, 44, 32, Paper.night, Paper.coral, pattern: Pattern.dots, print: Paper.sky, yaw: 0.34, carries: true),
      Present(Wrap.box, 27, 22, Paper.honey, Paper.petrol, pattern: Pattern.stripes, print: Paper.cream, yaw: -0.4),
    ),
    (Present(Wrap.bonbon, 54, 23, Paper.ruby, Paper.gold, print: Paper.cream), null),
  ];

  /// How much smaller all presents get before one of them has to stay away. "Samstag" is wider than "Freitag" and leaves less
  /// room, and a present that was there yesterday must not be gone today.
  static const _smaller = 0.72;

  /// As many presents as have room. On one long shelf all of them stand together.
  factory Heap.on(List<Shelf> shelves) {
    const tallest = 84.0, overlap = 5.0; // two presents on each other with a bow
    final each = shelves.length == 1 ? _stacks.length : _stacks.length ~/ 2;
    List<(Present, Present?)> stacksOf(int shelf) => [for (var i = 0; i < each; i++) _stacks[(i + shelf * each) % _stacks.length]];
    var scale = shelves.isEmpty ? 1.0 : (shelves.map((shelf) => shelf.room.height).reduce(math.min) / tallest).clamp(0.5, 1.5);
    final least = scale * _smaller;
    for (final (index, shelf) in shelves.indexed) {
      final fits = shelf.room.width / stacksOf(index).fold(overlap, (wide, stack) => wide + stack.$1.breadth - overlap);
      if (fits >= least) scale = math.min(scale, fits);
    }
    final rows = <List<Standing>>[], tops = <List<Standing>>[];
    for (final (index, shelf) in shelves.indexed) {
      final mine = stacksOf(index);
      var wide = overlap, count = 0;
      while (count < mine.length && (wide + mine[count].$1.breadth - overlap) * scale <= shelf.room.width + 0.01) {
        wide += mine[count++].$1.breadth - overlap;
      }
      if (count == 0) continue;
      // From the time outwards. Every other one stands a little further back.
      final air = math.max(0.0, math.min(9.0, (shelf.room.width / scale - wide) / count));
      final spread = wide + air * (count - 1);
      var at = shelf.room.center.dx + shelf.side * spread / 2 * scale;
      final row = <Standing>[], top = <Standing>[];
      for (final (i, (low, high)) in mine.take(count).indexed) {
        final foot = Offset(at - shelf.side * low.breadth / 2 * scale, shelf.room.bottom - (i.isOdd ? 5 * scale : 0));
        row.add((present: low, foot: foot, shelf: index, isOnTop: false));
        if (high != null) top.add((present: high, foot: foot + Offset(0, low.lid + high.overhang) * scale, shelf: index, isOnTop: true));
        at -= shelf.side * (low.breadth - overlap + air) * scale;
      }
      rows.add(row);
      tops.add(top);
    }
    final presents = [..._inTurn(rows), ..._inTurn(tops)];
    int depth(Standing present) => present.isOnTop ? 2 : ((shelves[present.shelf].room.bottom - present.foot.dy) < 1 ? 1 : 0);
    final fromBack = List.generate(presents.length, (i) => i)..sort((a, b) => depth(presents[a]) != depth(presents[b]) ? depth(presents[a]) - depth(presents[b]) : a - b);
    return Heap._(scale, presents, fromBack);
  }

  static List<Standing> _inTurn(List<List<Standing>> rows) => [
        for (var i = 0; i < rows.fold(0, (most, row) => math.max(most, row.length)); i++)
          for (final row in rows)
            if (i < row.length) row[i],
      ];
}
