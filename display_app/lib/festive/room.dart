import 'dart:math' as math;
import 'dart:ui';

import '../layout/layout_helpers.dart';
import 'greeting.dart';

/// What the festive days need of the mirror. A shelf for the presents only when the clock has no room for them.
typedef RoomNeeds = ({bool scene, bool greeting, bool shelf});

/// Where everything is on the festive days, and the modules moved so that nothing ever covers a word.
class FestiveRoom {
  /// The landscape along the bottom and the lights along the upper edge of the clock. Null when it is not Christmas.
  final Rect? scene, lights;

  /// Where the greeting is written: in the largest free room, or at the bottom.
  final Rect? greeting;

  /// Where the presents stand when the clock has no room for them: at the lower end of a free room, or at the bottom.
  final Rect? shelf;

  /// The places of the modules, in their order in the grid.
  final List<Rect> modules;

  /// How much lower than on other days the content of each module starts, to stay below the lights.
  final List<double> insets;

  const FestiveRoom._(this.scene, this.lights, this.greeting, this.shelf, this.modules, this.insets);

  factory FestiveRoom.of(Map<String, dynamic> grid, Size size, RoomNeeds needs) {
    final gap = gridGap(grid), side = size.shortestSide;
    final scene = needs.scene ? Rect.fromLTRB(0, size.height * 7 / 8, size.width, size.height) : null;
    // Down to here is room for the modules. Each part that finds no free room takes some from them.
    var low = scene?.top ?? size.height;
    var modules = scene == null ? gridPlaces(grid, size) : _above(low, grid, size, gap);
    Rect? lightsAbove(List<Rect> modules) => scene == null ? null : Rect.fromLTWH(0, _lightsTop(grid, modules, gap), size.width, 56 * side / 1080);
    List<Rect> taken() => [...modules, if (lightsAbove(modules) case final lights?) lights];
    Rect fromTheModules(double width, double height) {
      low -= height;
      modules = _above(low, grid, size, gap);
      return Rect.fromLTWH((size.width - width) / 2, low, width, height);
    }

    Rect? greeting, shelf;
    if (needs.shelf) {
      const form = 5.0;
      final free = _freeFor(form, taken(), Rect.fromLTRB(0, 0, size.width, low), side);
      final width = math.min(free?.width ?? double.infinity, 0.66 * side), height = width / form;
      shelf = free == null ? fromTheModules(width, height) : Rect.fromLTWH(free.room.center.dx - width / 2, free.room.bottom - height, width, height);
      if (shelf.bottom > low - 1) low = shelf.top;
    }
    if (needs.greeting) {
      final free = _freeFor(Greeting.form, [...taken(), if (shelf != null) shelf], Rect.fromLTRB(0, 0, size.width, low), side);
      final width = free?.width ?? 0.62 * side, height = width / Greeting.form;
      greeting = free == null ? fromTheModules(width, height) : Rect.fromCenter(center: free.room.center, width: width, height: height);
    }

    final lights = lightsAbove(modules);
    return FestiveRoom._(scene, lights, greeting, shelf, modules, [
      for (final place in modules)
        lights != null && place.top < lights.bottom && place.bottom > lights.top ? math.max(0.0, lights.bottom + 4 - place.top - modulePadding) : 0.0,
    ]);
  }

  /// What reaches into the scene gets shorter. If less than half of a module were left, all of them move together instead.
  static List<Rect> _above(double sceneTop, Map<String, dynamic> grid, Size size, double gap) {
    final everyday = gridPlaces(grid, size);
    final limit = sceneTop - gap;
    final shortened = [for (final place in everyday) _endingAt(limit, place)];
    if (everyday.indexed.every((entry) => shortened[entry.$1].height >= entry.$2.height / 2)) return shortened;
    return [for (final place in gridPlaces(grid, Size(size.width, sceneTop))) _endingAt(limit, place)];
  }

  /// The free room with the largest place for something of this [form] (its width for a height of 1), and how wide it can be there.
  /// Null when it would be too small to read from the other side of a room.
  static ({Rect room, double width})? _freeFor(double form, List<Rect> taken, Rect all, double side) {
    const margin = 24.0;
    final most = 0.8 * side;
    var width = 0.42 * side;
    Rect? best;
    for (final left in {all.left, for (final place in taken) place.right}) {
      for (final right in {all.right, for (final place in taken) place.left}) {
        final between = [for (final place in taken) if (place.left < right && place.right > left) place]..sort((a, b) => a.top.compareTo(b.top));
        var top = all.top;
        for (final place in [...between, Rect.fromLTRB(left, all.bottom, right, all.bottom)]) {
          final free = Rect.fromLTRB(left, top, right, place.top);
          final fits = math.min(most, math.min(free.width - 2 * margin, (free.height - 2 * margin) * form));
          if (fits > width) {
            width = fits;
            best = free;
          }
          top = math.max(top, place.bottom);
        }
      }
    }
    return best == null ? null : (room: best, width: width);
  }

  static Rect _endingAt(double limit, Rect place) =>
      place.bottom <= limit ? place : Rect.fromLTRB(place.left, place.top, place.right, math.max(place.top, limit));

  /// The lights go across the whole mirror. Where they would cut through another module beside the clock, and without a
  /// clock, they hang at the top.
  static double _lightsTop(Map<String, dynamic> grid, List<Rect> modules, double gap) {
    final types = [for (final module in grid['modules'] as List) module['type']];
    final clocks = [for (final (index, place) in modules.indexed) if (types[index] == 'clock') place.top];
    if (clocks.isEmpty) return 0;
    final top = math.max(0.0, clocks.reduce(math.min) - gap);
    return modules.any((place) => place.top < top && place.bottom > top + 0.5) ? 0 : top;
  }
}
