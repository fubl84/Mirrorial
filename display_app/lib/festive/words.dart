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

  List<Rect> _find() => [for (final (place, _) in _paragraphs()) place];

  /// The room that the words of a [clock] need in every minute of the day: a 1 is narrow, a 0 is not.
  List<Rect> allDayAt(Rect clock) {
    final words = [for (final (place, text) in _paragraphs()) if (place.overlaps(clock)) (place, text)];
    if (words.isEmpty) return const [];
    final grows = words.map((word) => _growthOf(word.$2) * word.$1.width / math.max(1, word.$2.size.width)).reduce(math.max);
    final all = words.map((word) => word.$1).reduce((a, b) => a.expandToInclude(b));
    final toEachSide = (all.center.dx - clock.center.dx).abs() < 4 ? grows / 2 : grows;
    return [for (final (place, _) in words) Rect.fromLTRB(place.left - toEachSide, place.top, place.right + toEachSide, place.bottom)];
  }

  static double _growthOf(RenderParagraph paragraph) {
    final text = paragraph.text.toPlainText();
    if (!text.contains(RegExp(r'\d:\d\d'))) return 0;
    var widest = 0.0;
    for (var digit = 0; digit < 10; digit++) {
      final painter = TextPainter(
        text: TextSpan(text: text.replaceAll(RegExp(r'\d'), '$digit'), style: paragraph.text.style),
        textDirection: paragraph.textDirection,
        textScaler: paragraph.textScaler,
      )..layout();
      widest = math.max(widest, painter.width);
      painter.dispose();
    }
    return math.max(0, widest - paragraph.size.width);
  }

  List<(Rect, RenderParagraph)> _paragraphs() {
    final modules = grid.currentContext?.findRenderObject();
    if (modules == null) return const [];
    final found = <(Rect, RenderParagraph)>[];
    void look(RenderObject object) {
      if (object is RenderAnimatedOpacity && object.opacity.value == 0) return;
      if (object is RenderParagraph) found.add((MatrixUtils.transformRect(object.getTransformTo(modules), Offset.zero & object.size), object));
      object.visitChildren(look);
    }

    look(modules);
    return found;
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
