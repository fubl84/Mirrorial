import 'dart:math' as math;
import 'dart:ui';

import '../layout/layout_helpers.dart';

/// Where everything is while it is Christmas on the mirror: the scene along the bottom, the lights along the upper edge of
/// the clock, and the modules moved so that neither ever covers a word.
class ChristmasRoom {
  final Rect scene;
  final Rect lights;

  /// The places of the modules, in their order in the grid.
  final List<Rect> modules;

  /// How much lower than on other days the content of each module starts, to stay below the lights.
  final List<double> insets;

  const ChristmasRoom._(this.scene, this.lights, this.modules, this.insets);

  factory ChristmasRoom.of(Map<String, dynamic> grid, Size size) {
    final gap = gridGap(grid);
    final scene = Rect.fromLTRB(0, size.height * 7 / 8, size.width, size.height);
    final modules = _above(scene.top, grid, size, gap);

    final height = 56 * size.shortestSide / 1080;
    final lights = Rect.fromLTWH(0, _lightsTop(grid, modules, gap), size.width, height);
    return ChristmasRoom._(scene, lights, modules, [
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
