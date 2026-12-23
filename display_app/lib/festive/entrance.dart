import 'package:flutter/animation.dart';

/// The way of a look to the glass. Its pictures take the small board a moment, so they are drawn while nothing of the look is
/// shown. Then all of it fades in together.
class Entrance {
  static const _fade = 2.5; // seconds

  /// The first picture of the mirror draws what is kept. Two can be under way at once, so with the next but one the graphics
  /// chip is done with it.
  static const _unseen = 3;

  int _drawn = 0;
  double? _last;
  double? _start;

  double shownAt(double seconds) {
    if (seconds != _last) _drawn++;
    _last = seconds;
    if (_drawn <= _unseen) return 0;
    return Curves.easeInOut.transform(((seconds - (_start ??= seconds)) / _fade).clamp(0.0, 1.0));
  }
}
