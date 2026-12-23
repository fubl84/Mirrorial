import 'dart:math' as math;
import 'dart:ui';

/// What of the mirror is free. Nothing of the party may be on what is [taken].
class FreePlaces {
  final Rect mirror;
  final List<Rect> taken;

  const FreePlaces(this.mirror, this.taken);

  FreePlaces without(Iterable<Rect> places) => FreePlaces(mirror, [...taken, ...places]);

  bool isFree(Rect place) => place.left >= mirror.left && place.top >= mirror.top && place.right <= mirror.right && place.bottom <= mirror.bottom && !taken.any((other) => other.overlaps(place));

  /// The free pieces of a band, over its whole height, from left to right.
  List<({double from, double to})> along(Rect band) {
    if (band.top < mirror.top || band.bottom > mirror.bottom) return const [];
    final inTheWay = [for (final place in taken) if (place.overlaps(band)) place]..sort((a, b) => a.left.compareTo(b.left));
    final pieces = <({double from, double to})>[];
    var from = math.max(band.left, mirror.left);
    for (final place in inTheWay) {
      if (place.left > from) pieces.add((from: from, to: place.left));
      from = math.max(from, place.right);
    }
    final end = math.min(band.right, mirror.right);
    if (end > from) pieces.add((from: from, to: end));
    return pieces;
  }
}
