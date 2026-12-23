import 'dart:ui';

import 'tree_glow.dart';

/// How Christmas looks on the mirror. A look is in looks/<name>/ and knows nothing of settings, days and time zones.
///
/// Everything is drawn for one moment: the same values give the same picture, however often it is asked for. What stands
/// still is drawn once and kept until [dispose]. [shown] is how far the look has appeared: with 0 it only draws what it
/// keeps, with 1 it is all there.
abstract interface class ChristmasLook {
  /// The landscape along the bottom, with one decorated tree.
  void paintScene(Canvas canvas, Size size, double seconds, {double shown = 1, TreeGlow tree = TreeGlow.lit});

  /// Snow on the whole mirror, in front of the landscape and behind the modules. It keeps away from the [words].
  void paintSnow(Canvas canvas, Size size, double seconds, {double shown = 1, List<Rect> words = const []});

  /// The greeting of Christmas Eve, in the middle of its place. [written] is how far the pen has come, from 0 to 1.
  void paintGreeting(Canvas canvas, Size size, double seconds, String text, {double shown = 1, double written = 1});

  /// A string of lights across the full width.
  void paintLights(Canvas canvas, Size size, double seconds, {double shown = 1});

  void dispose();
}
