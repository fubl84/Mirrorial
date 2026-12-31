import 'dart:math' as math;

import 'package:flutter/material.dart';

/// The sizes of a module that makes its letters fit: from that of the settings down to the smallest one. 1 is the usual size.
Iterable<double> readableScales(ThemeData theme) sync* {
  const normalFontSetting = 16;
  // Below this a small letter of 22 points is under 2.9 mm high on a mirror of 24 inches, as in the daily brief.
  const smallest = 0.77;
  var scale = math.max(smallest, theme.textTheme.bodyLarge!.fontSize! / normalFontSetting);
  for (; scale > smallest; scale *= 0.94) {
    yield scale;
  }
  yield smallest;
}

/// A text in rows of [width]. [isWhole] is false when words of it are missing or one is torn apart.
({Size size, bool isWhole}) measureText(String text, TextStyle style, double width, int rows) {
  final painter = TextPainter(text: TextSpan(text: text, style: style), textDirection: TextDirection.ltr, maxLines: rows, ellipsis: '…')..layout(maxWidth: width);
  final measured = (size: painter.size, isWhole: !painter.didExceedMaxLines && painter.minIntrinsicWidth <= width);
  painter.dispose();
  return measured;
}

TextStyle _quietStyle(ThemeData theme, double scale) =>
    theme.textTheme.titleMedium!.copyWith(fontSize: 22 * scale, height: 1.2, letterSpacing: 0, color: theme.textTheme.bodyMedium!.color);

/// A sentence in the place of everything else, as large as it fits.
class Sentence extends StatelessWidget {
  static const _mostRows = 2;

  final String text;

  const Sentence(this.text, {super.key});

  @override
  Widget build(BuildContext context) => LayoutBuilder(
        builder: (context, constraints) {
          final theme = Theme.of(context);
          TextStyle styleOf(double scale) => _quietStyle(theme, scale);
          final scales = readableScales(theme).toList();
          final scale = scales.firstWhere((scale) {
            final (:size, :isWhole) = measureText(text, styleOf(scale), constraints.maxWidth, _mostRows);
            return isWhole && size.height <= constraints.maxHeight;
          }, orElse: () => scales.last);
          return Text(text, style: styleOf(scale), maxLines: _mostRows, overflow: TextOverflow.ellipsis);
        },
      );
}

/// One line that says that there is nothing to do, as large as the settings want it.
class CalmLine extends StatelessWidget {
  static const _mostRows = 3;

  /// The first one that fits is shown.
  final List<String> texts;
  final Size room;

  const CalmLine(this.texts, {super.key, required this.room});

  static double _iconOf(double scale) => 22 * scale * 1.15;
  static double _gapOf(double scale) => 10 * scale;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final choices = [for (final text in texts) for (final scale in readableScales(theme)) (text, scale)];
    final (text, scale) = choices.firstWhere((choice) {
      final (text, scale) = choice;
      final (:size, :isWhole) = measureText(text, _quietStyle(theme, scale), room.width - _iconOf(scale) - _gapOf(scale), _mostRows);
      return isWhole && size.height <= room.height;
    }, orElse: () => choices.last);
    final style = _quietStyle(theme, scale);
    return Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(Icons.check_circle_outline_rounded, size: _iconOf(scale), color: style.color),
        SizedBox(width: _gapOf(scale)),
        Flexible(child: Text(text, style: style, maxLines: _mostRows, overflow: TextOverflow.ellipsis)),
      ],
    );
  }
}
