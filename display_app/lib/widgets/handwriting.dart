/// A note as handwriting on the glass: how its words are set, and how they write themselves.
library;

import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../models/note.dart';

/// How large something is written. The sizes are made for a mirror of 24 inches with 1080 pixels, read from two metres.
///
/// [most] and [least] are for the words, [name] for the one who has signed it. [light] is what is left of the colours: the note from
/// before is dimmer than the newest one.
typedef HandSize = ({double most, double least, double name, double light});

const _ink = Color(0xFFFFF4EA), _grey = Color(0xFFB9B2AC);
const _smallestTime = 17.0; // as in readable_text.dart
const _lineHeight = 1.0, _signHeight = 1.2; // of the size of the letters
final _signs = RegExp('[♥☺☀★☕]'); // as SIGNS in backend/src/notes/text.mjs
const _mayBreak = '\u200b'; // a row of hearts is no word

/// The words of a note, broken into lines of about the same length and as large as the room allows.
class HandLayout {
  final Note note;
  final String when;
  final HandSize size;
  final TextAlign align;
  final String? font; // of the settings, for the time and for letters that the handwriting does not have
  final double fontSize;
  final List<({String text, double width})> lines;
  final double signWidth;

  /// False when words of it are missing.
  final bool isWhole;

  HandLayout._(this.note, this.when, this.size, this.align, this.font, this.fontSize, this.lines, {required this.isWhole})
      : signWidth = _hasSign(note, when) ? _widthOf(_signOf(note, when, _signSizeOf(size, fontSize), size.light, font)) : 0;

  factory HandLayout.fit(Note note, {required String when, required Size room, required HandSize size, required TextAlign align, required String? font}) {
    HandLayout? at(double fontSize, {required int most}) {
      final sign = _hasSign(note, when) ? _signSizeOf(size, fontSize) * _signHeight : 0.0;
      final fits = ((room.height - sign) / (fontSize * _lineHeight)).floor();
      final lines = _broken(note.text, fontSize, room.width, size.light, font, math.min(fits, most));
      return lines == null ? null : HandLayout._(note, when, size, align, font, fontSize, lines, isWhole: true);
    }

    const step = 0.96;
    // One line is read at a glance, so it comes first.
    for (var fontSize = size.most; fontSize >= math.max(size.least, size.most * 0.72); fontSize *= step) {
      if (at(fontSize, most: 1) case final line?) return line;
    }
    for (var fontSize = size.most; fontSize > size.least; fontSize *= step) {
      if (at(fontSize, most: 20) case final page?) return page;
    }
    return at(size.least, most: 20) ?? HandLayout._cut(note, when, size, align, font, room);
  }

  /// The smallest letters have no room either. A word that is wider than the room goes on in the next line, and what is still too much is
  /// cut. The name stays.
  factory HandLayout._cut(Note note, String when, HandSize size, TextAlign align, String? font, Size room) {
    final sign = _hasSign(note, when) ? _signSizeOf(size, size.least) * _signHeight : 0.0;
    final rows = math.max(1, ((room.height - sign) / (size.least * _lineHeight)).floor());
    final painter = _painterOf(note.text, size.least, size.light, font)..layout(maxWidth: room.width);
    final all = _linesOf(painter, size.least, size.light, font), lines = all.take(rows).toList();
    painter.dispose();
    if (all.length <= rows) return HandLayout._(note, when, size, align, font, size.least, all, isWhole: true);
    final last = (text: '${lines.removeLast().text} …', width: room.width);
    return HandLayout._(note, when, size, align, font, size.least, [...lines, last], isWhole: false);
  }

  double get width => math.max(signWidth, lines.fold(0, (widest, line) => math.max(widest, line.width)));
  double get height => lines.length * lineHeight + (hasSign ? signSize * _signHeight : 0);
  double get lineHeight => fontSize * _lineHeight;
  double get signSize => _signSizeOf(size, fontSize);
  bool get hasSign => _hasSign(note, when);

  /// At most three seconds, whatever the length.
  double get writingSeconds => (0.9 + 0.026 * note.text.length).clamp(1.2, 3.0);

  static bool _hasSign(Note note, String when) => note.name.isNotEmpty || when.isNotEmpty;
  static double _signSizeOf(HandSize size, double fontSize) => math.min(size.name, fontSize);

  /// Null when it needs more lines than [most], or when a word is wider than the room.
  static List<({String text, double width})>? _broken(String text, double fontSize, double width, double light, String? font, int most) {
    if (most < 1) return null;
    final painter = _painterOf(text, fontSize, light, font);
    int linesAt(double width) => (painter..layout(maxWidth: width)).computeLineMetrics().length;
    bool isTorn(double width) => painter.minIntrinsicWidth > width;
    try {
      final count = linesAt(width);
      if (count > most || isTorn(width)) return null;
      var low = 0.0, high = width;
      while (count > 1 && high - low > 4) {
        final middle = (low + high) / 2;
        final isEnough = linesAt(middle) <= count && !isTorn(middle);
        isEnough ? high = middle : low = middle;
      }
      linesAt(high);
      return _linesOf(painter, fontSize, light, font);
    } finally {
      painter.dispose();
    }
  }

  static List<({String text, double width})> _linesOf(TextPainter painter, double fontSize, double light, String? font) {
    final text = painter.plainText, lines = <({String text, double width})>[];
    int endAt(int offset) => painter.getLineBoundary(TextPosition(offset: offset)).end;
    for (var from = 0, to = 0; from < text.length; from = to) {
      to = endAt(from);
      // In a browser the first letter of a line belongs to the line before it.
      if (to <= from) to = math.max(endAt(from + 1), from + 1);
      final line = text.substring(from, to).replaceAll(_mayBreak, '').trim();
      if (line.isNotEmpty) lines.add((text: line, width: _widthOf(_wordsOf(line, fontSize, light, font, Note.plain))));
    }
    return lines;
  }

  static TextPainter _painterOf(String text, double fontSize, double light, String? font) =>
      TextPainter(text: _wordsOf(text.replaceAllMapped(_signs, (sign) => '${sign[0]}$_mayBreak'), fontSize, light, font, Note.plain), textDirection: TextDirection.ltr, strutStyle: strutOf(fontSize));

  static double _widthOf(InlineSpan span) {
    final painter = TextPainter(text: span, textDirection: TextDirection.ltr)..layout();
    final width = painter.width.ceilToDouble();
    painter.dispose();
    return width;
  }
}

/// A sign is as high as its line and not higher.
StrutStyle strutOf(double fontSize) => StrutStyle(fontFamily: 'Handwriting', fontSize: fontSize, height: _lineHeight, forceStrutHeight: true);

Color _dimmed(Color color, double light) => Color.lerp(Colors.black, color, light)!;

TextStyle _hand(double fontSize, Color color, String? font) => TextStyle(
      inherit: false, fontFamily: 'Handwriting', fontFamilyFallback: [if (font != null) font, 'Roboto'], fontSize: fontSize, height: _lineHeight, color: color, textBaseline: TextBaseline.alphabetic);

/// The signs stand in the colour of the one who writes.
TextSpan _wordsOf(String text, double fontSize, double light, String? font, Color color) {
  final parts = <TextSpan>[];
  text.splitMapJoin(
    _signs,
    onMatch: (sign) {
      parts.add(TextSpan(text: sign[0], style: TextStyle(fontFamily: 'NoteSigns', fontSize: fontSize * 0.72, color: _dimmed(color, light))));
      return '';
    },
    onNonMatch: (words) {
      if (words.isNotEmpty) parts.add(TextSpan(text: words));
      return '';
    },
  );
  return TextSpan(style: _hand(fontSize, _dimmed(_ink, light), font), children: parts);
}

TextSpan _signOf(Note note, String when, double fontSize, double light, String? font) => TextSpan(
      style: _hand(fontSize, _dimmed(note.color, light), font),
      children: [
        if (note.name.isNotEmpty) TextSpan(text: note.name),
        if (note.name.isNotEmpty && when.isNotEmpty) const TextSpan(text: '  '),
        if (when.isNotEmpty) TextSpan(text: when, style: TextStyle(fontFamily: font ?? 'Roboto', fontSize: math.max(0.46 * fontSize, _smallestTime), color: _dimmed(_grey, light))),
      ],
    );

/// The note as [layout] has set it. While [pen] is not null it goes from 0 to 1, and only so much of it is written: the words take
/// most of the time, then comes the name.
class Handwriting extends StatelessWidget {
  static const _forWords = 0.85;

  final HandLayout layout;
  final ValueListenable<double>? pen;

  const Handwriting(this.layout, {super.key, this.pen});

  @override
  Widget build(BuildContext context) {
    final HandLayout(:note, :size, :font, :fontSize, :lines, :align) = layout;
    final length = lines.fold(0.0, (sum, line) => sum + line.width);
    var before = 0.0;

    Widget written(Widget words, double from, double to) => switch (pen) {
          null => words,
          final pen => CustomPaint(
              foregroundPainter: _Tip(pen, from, to, _dimmed(note.color, size.light), fontSize),
              child: ClipRect(clipper: _Written(pen, from, to, fontSize), child: words),
            ),
        };

    return SizedBox(
      width: layout.width,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: switch (align) { TextAlign.left => CrossAxisAlignment.start, TextAlign.right => CrossAxisAlignment.end, _ => CrossAxisAlignment.center },
        children: [
          for (final (index, (:text, :width)) in lines.indexed)
            SizedBox(
              width: width,
              height: layout.lineHeight,
              child: written(
                Text.rich(
                  _wordsOf(text, fontSize, size.light, font, note.color),
                  strutStyle: strutOf(fontSize),
                  textScaler: TextScaler.noScaling,
                  maxLines: 1,
                  softWrap: false,
                  overflow: layout.isWhole || index < lines.length - 1 ? TextOverflow.visible : TextOverflow.ellipsis,
                ),
                before / length * _forWords,
                (before += width) / length * _forWords,
              ),
            ),
          if (layout.hasSign)
            Align(
              alignment: align == TextAlign.left ? Alignment.centerLeft : Alignment.centerRight,
              heightFactor: 1,
              child: SizedBox(
                width: layout.signWidth,
                height: layout.signSize * _signHeight,
                child: written(
                  Text.rich(_signOf(note, layout.when, layout.signSize, size.light, font), textScaler: TextScaler.noScaling, maxLines: 1, softWrap: false, overflow: TextOverflow.visible),
                  _forWords,
                  1,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// How much of a line that is written between [from] and [to] is there.
double _partOf(double pen, double from, double to) => ((pen - from) / math.max(0.0001, to - from)).clamp(0.0, 1.0);

class _Written extends CustomClipper<Rect> {
  final ValueListenable<double> pen;
  final double from, to, fontSize;

  _Written(this.pen, this.from, this.to, this.fontSize) : super(reclip: pen);

  @override
  Rect getClip(Size size) {
    final part = _partOf(pen.value, from, to), swing = 0.5 * fontSize; // a long letter reaches out of its line
    return part == 0 ? Rect.zero : Rect.fromLTRB(-swing, -swing, size.width * part + (part == 1 ? swing : 0), size.height + swing);
  }

  @override
  bool shouldReclip(_Written old) => old.pen != pen || old.from != from || old.to != to;
}

/// The light at the tip of the pen.
class _Tip extends CustomPainter {
  final ValueListenable<double> pen;
  final double from, to;
  final Color color;
  final double fontSize;

  _Tip(this.pen, this.from, this.to, this.color, this.fontSize) : super(repaint: pen);

  @override
  void paint(Canvas canvas, Size size) {
    final part = _partOf(pen.value, from, to);
    if (part == 0 || part == 1) return;
    final tip = Offset(size.width * part, size.height * 0.62), radius = 0.3 * fontSize;
    canvas.drawCircle(tip, radius, Paint()..shader = ui.Gradient.radial(tip, radius, [color.withValues(alpha: 0.95), color.withValues(alpha: 0.35), color.withValues(alpha: 0)], const [0, 0.3, 1]));
  }

  @override
  bool shouldRepaint(_Tip old) => old.pen != pen || old.from != from || old.to != to || old.color != color;
}
