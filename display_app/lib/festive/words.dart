import 'dart:math' as math;

import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Where the words of the modules are now, so that no flake looks like a dot on a letter.
class WordPlaces {
  /// The key of the grid with all modules.
  final grid = GlobalKey();

  List<Rect> _places = const [];
  double? _found;

  /// They are looked up again every two seconds: the time grows, and pages turn.
  List<Rect> at(double seconds) {
    final found = _found;
    if (found == null || seconds - found >= 2) {
      _found = seconds;
      _places = _find();
    }
    return _places;
  }

  List<Rect> _find() {
    final modules = grid.currentContext?.findRenderObject();
    if (modules == null) return const [];
    final places = <Rect>[];
    void look(RenderObject object) {
      if (object is RenderAnimatedOpacity && object.opacity.value == 0) return;
      if (object is RenderParagraph) places.add(MatrixUtils.transformRect(object.getTransformTo(modules), Offset.zero & object.size));
      object.visitChildren(look);
    }

    look(modules);
    return places;
  }
}

final wordPlacesProvider = Provider((ref) => WordPlaces());

/// How much of a flake of this [radius] is left at a place: it melts when it comes near a word, and comes back behind it.
double besideWords(double x, double y, double radius, List<Rect> words) {
  const melts = 14.0; // pixels
  var nearest = double.infinity;
  for (final word in words) {
    final dx = math.max(0.0, math.max(word.left - x, x - word.right));
    final dy = math.max(0.0, math.max(word.top - y, y - word.bottom));
    nearest = math.min(nearest, dx * dx + dy * dy);
  }
  return ((math.sqrt(nearest) - radius) / melts).clamp(0.0, 1.0);
}
