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

  List<Rect> _find() => [for (final (place, _, _) in _paragraphs()) place];

  /// The lines of all words as they are now, each only as wide as it is written: a paragraph is as wide as its module. What
  /// is cut off is none.
  List<Rect> lines() => [
        for (final (place, clip, paragraph) in _paragraphs())
          for (final line in _linesOf(paragraph))
            if (Rect.fromLTRB(
              place.left + line.left * place.width / paragraph.size.width,
              place.top + line.top * place.height / paragraph.size.height,
              place.left + line.right * place.width / paragraph.size.width,
              place.top + line.bottom * place.height / paragraph.size.height,
            ).intersect(place).intersect(clip)
                case final seen when !seen.isEmpty)
              seen,
      ];

  static final _lines = Expando<(InlineSpan, Size, List<Rect>)>();

  static List<Rect> _linesOf(RenderParagraph paragraph) {
    if (paragraph.size.isEmpty) return const [];
    if (_lines[paragraph] case (final text, final size, final lines)? when text == paragraph.text && size == paragraph.size) return lines;
    final boxes = paragraph.getBoxesForSelection(TextSelection(baseOffset: 0, extentOffset: paragraph.text.toPlainText().length));
    final lines = [for (final box in boxes) box.toRect()];
    _lines[paragraph] = (paragraph.text, paragraph.size, lines);
    return lines;
  }

  /// The room that the words of a [clock] need in every minute of the day: a 1 is narrow, a 0 is not.
  List<Rect> allDayAt(Rect clock) {
    final words = [for (final (place, _, text) in _paragraphs()) if (place.overlaps(clock)) (place, text)];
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

  /// All paragraphs with their places, and what cuts them off.
  List<(Rect, Rect, RenderParagraph)> _paragraphs() {
    final modules = grid.currentContext?.findRenderObject();
    if (modules == null) return const [];
    final found = <(Rect, Rect, RenderParagraph)>[];
    Rect placeOf(RenderBox box) => MatrixUtils.transformRect(box.getTransformTo(modules), Offset.zero & box.size);
    void look(RenderObject object, Rect clip) {
      if (object is RenderAnimatedOpacity && object.opacity.value == 0) return;
      if (object is RenderParagraph) found.add((placeOf(object), clip, object));
      final inside = object is RenderClipRect ? clip.intersect(placeOf(object)) : clip;
      object.visitChildren((child) => look(child, inside));
    }

    look(modules, Rect.largest);
    return found;
  }
}

final wordPlacesProvider = Provider((ref) => WordPlaces());

/// How far it is from a place to the next word. 0 on a word.
double distanceToWords(double x, double y, List<Rect> words) {
  var nearest = double.infinity;
  for (final word in words) {
    final dx = math.max(0.0, math.max(word.left - x, x - word.right));
    final dy = math.max(0.0, math.max(word.top - y, y - word.bottom));
    nearest = math.min(nearest, dx * dx + dy * dy);
  }
  return math.sqrt(nearest);
}

/// How much of a flake of this [radius] is left at a place: it melts when it comes near a word, and comes back behind it.
double besideWords(double x, double y, double radius, List<Rect> words) {
  const melts = 14.0; // pixels
  return ((distanceToWords(x, y, words) - radius) / melts).clamp(0.0, 1.0);
}
