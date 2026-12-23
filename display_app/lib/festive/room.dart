import 'dart:math' as math;
import 'dart:ui';

import '../layout/layout_helpers.dart';
import 'greeting.dart';

/// Where everything is while it is Christmas on the mirror: the scene along the bottom, the lights along the upper edge of
/// the clock, and the modules moved so that neither ever covers a word.
class ChristmasRoom {
  final Rect scene;
  final Rect lights;

  /// Where the greeting of Christmas Eve is written: in the largest free room, or right above the scene. Null on other days.
  final Rect? greeting;

  /// The places of the modules, in their order in the grid.
  final List<Rect> modules;

  /// How much lower than on other days the content of each module starts, to stay below the lights.
  final List<double> insets;

  const ChristmasRoom._(this.scene, this.lights, this.greeting, this.modules, this.insets);

  factory ChristmasRoom.of(Map<String, dynamic> grid, Size size, {bool isEve = false}) {
    final gap = gridGap(grid);
    final scene = Rect.fromLTRB(0, size.height * 7 / 8, size.width, size.height);
    final height = 56 * size.shortestSide / 1080;
    var modules = _above(scene.top, grid, size, gap);
    Rect lightsAbove(List<Rect> modules) => Rect.fromLTWH(0, _lightsTop(grid, modules, gap), size.width, height);

    Rect? greeting;
    if (isEve) {
      greeting = _freeFor(Greeting.form, [...modules, lightsAbove(modules)], Rect.fromLTRB(0, 0, size.width, scene.top), size.shortestSide);
      if (greeting == null) {
        // No room is free, so the modules leave some above the scene for this day.
        final width = 0.62 * size.shortestSide;
        greeting = Rect.fromLTWH((size.width - width) / 2, scene.top - width / Greeting.form, width, width / Greeting.form);
        modules = _above(greeting.top, grid, size, gap);
      }
    }

    final lights = lightsAbove(modules);
    return ChristmasRoom._(scene, lights, greeting, modules, [
      for (final place in modules)
        place.top < lights.bottom && place.bottom > lights.top ? math.max(0.0, lights.bottom + 4 - place.top - modulePadding) : 0.0,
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

  /// The largest place for something of this [form] (its width for a height of 1) that covers nothing of [taken]. Null when it
  /// would be too small to read from the other side of a room.
  static Rect? _freeFor(double form, List<Rect> taken, Rect all, double side) {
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
            best = Rect.fromCenter(center: free.center, width: fits, height: fits / form);
          }
          top = math.max(top, place.bottom);
        }
      }
    }
    return best;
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
