import 'dart:ui';

/// How Christmas looks on the mirror. A look is in looks/<name>/ and knows nothing of settings, days and time zones.
///
/// Everything is drawn for one moment: the same values give the same picture, however often it is asked for. What stands
/// still is drawn once and kept until [dispose]. [shown] is how far the look has appeared: with 0 it only draws what it
/// keeps, with 1 it is all there.
abstract interface class ChristmasLook {
  /// The landscape along the bottom.
  void paintScene(Canvas canvas, Size size, double seconds, {double shown = 1});

  /// Snow on the whole mirror, in front of the landscape and behind the modules. It keeps away from the [words].
  void paintSnow(Canvas canvas, Size size, double seconds, {double shown = 1, List<Rect> words = const []});

  /// A string of lights across the full width.
  void paintLights(Canvas canvas, Size size, double seconds, {double shown = 1});

  void dispose();
}
