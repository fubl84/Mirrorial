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

/// A sentence in the place of everything else, as large as it fits.
class Sentence extends StatelessWidget {
  static const _mostRows = 2;

  final String text;

  const Sentence(this.text, {super.key});

  @override
  Widget build(BuildContext context) => LayoutBuilder(
        builder: (context, constraints) {
          final theme = Theme.of(context);
          TextStyle styleOf(double scale) =>
              theme.textTheme.titleMedium!.copyWith(fontSize: 22 * scale, height: 1.2, letterSpacing: 0, color: theme.textTheme.bodyMedium!.color);
          final scales = readableScales(theme).toList();
          final scale = scales.firstWhere((scale) {
            final (:size, :isWhole) = measureText(text, styleOf(scale), constraints.maxWidth, _mostRows);
            return isWhole && size.height <= constraints.maxHeight;
          }, orElse: () => scales.last);
          return Text(text, style: styleOf(scale), maxLines: _mostRows, overflow: TextOverflow.ellipsis);
        },
      );
}
