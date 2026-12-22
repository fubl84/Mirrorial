import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../models/brief_card.dart';
import '../../services/context_service.dart';

/// How long the card and its frame take to change.
const briefFade = Duration(milliseconds: 400);

/// The daily brief: up to three lines, each with its time on the left, and a dim note. Every word comes from the
/// backend. With nothing to say it takes no space.
class DailyBriefModule extends ConsumerWidget {
  const DailyBriefModule({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final card = ref.watch(visibleBriefProvider);
    // The fade of a changed text then paints this card again and not the whole mirror.
    return RepaintBoundary(
      // Which texts fit is measured, and at the start the card can be there before its font.
      child: ListenableBuilder(
        listenable: PaintingBinding.instance.systemFonts,
        builder: (context, _) => LayoutBuilder(
          builder: (context, constraints) {
            final (page, look) = _pageFor(card, Theme.of(context), constraints.biggest);
            return _Fading(
              width: constraints.maxWidth,
              // A line keeps its widgets as long as the card is about the same things. Then only a changed text fades.
              child: page.isEmpty
                  ? const SizedBox.shrink()
                  : _PageView(key: ValueKey(page.lines.map((line) => line.key).join('\n')), page: page, look: look),
            );
          },
        ),
      ),
    );
  }
}

(_Page, _Look) _pageFor(BriefCard card, ThemeData theme, Size room) {
  final normal = _Look(theme, room.width, atMost: math.min(1, room.height / _Look._lowestHeight));
  final look = _Look(theme, room.width, atMost: math.max(normal.scale, room.height / _Look._fullHeight));
  final page = _Page.fit(card, look, room.height);
  // A large font setting must not push anything off the card.
  return page.isComplete || look.scale == normal.scale ? (page, look) : (_Page.fit(card, normal, room.height), normal);
}

/// Sizes and colours. The sizes are made for a mirror of 24 inches with 1080 pixels, read from two metres.
class _Look {
  static const _normalFontSetting = 16;

  /// The narrowest card on which the longest detail finds room in two rows at full size.
  static const _fullWidth = 774;

  /// The height of three lines with a detail in two rows, and a note. A lower card does not grow with the font setting.
  static const _fullHeight = 463;

  /// The height of a title in two rows. A card that is lower still gets smaller.
  static const _lowestHeight = 94;

  /// Below this a small letter is under 2.9 mm high, the least for two metres.
  static const _smallest = 0.68;

  final double scale;
  final double width;
  final Color accent;
  final TextStyle time;
  final TextStyle day;
  final TextStyle main;
  final TextStyle detail;
  final TextStyle note;

  factory _Look(ThemeData theme, double width, {required double atMost}) {
    final fontSetting = theme.textTheme.bodyLarge!.fontSize! / _normalFontSetting;
    final scale = math.max(_smallest, [fontSetting, width / _fullWidth, atMost].reduce(math.min));
    final white = theme.textTheme.bodyLarge!.color!;
    TextStyle sized(TextStyle? style, double size, double height, Color color) =>
        style!.copyWith(fontSize: size * scale, height: height, letterSpacing: 0, color: color);
    Color grey(double strength) => Color.lerp(Colors.black, white, strength)!;

    return _Look._(
      scale: scale,
      width: width,
      accent: theme.iconTheme.color!,
      time: sized(theme.textTheme.bodyLarge, 38, 1.2, grey(0.7)).copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
      day: sized(theme.textTheme.bodyLarge, 26, 1.2, grey(0.7)),
      main: sized(theme.textTheme.titleMedium, 38, 1.2, white),
      detail: sized(theme.textTheme.bodyLarge, 29, 1.25, grey(0.8)),
      note: sized(theme.textTheme.bodyLarge, 29, 1.25, grey(0.55)),
    );
  }

  const _Look._({
    required this.scale,
    required this.width,
    required this.accent,
    required this.time,
    required this.day,
    required this.main,
    required this.detail,
    required this.note,
  });

  double get timeWidth => 176 * scale;
  double get columnGap => 16 * scale;
  double get lineGap => 24 * scale;
  double get textWidth => math.max(0, width - timeWidth - columnGap);
}

const _maxRows = 2;

TextPainter _lay(String text, TextStyle style, double width, {int rows = _maxRows}) => TextPainter(
      text: TextSpan(text: text, style: style),
      textDirection: TextDirection.ltr,
      maxLines: rows,
      ellipsis: '…',
    )..layout(maxWidth: width);

bool _fits(String text, TextStyle style, double width, {int rows = _maxRows}) {
  final painter = _lay(text, style, width, rows: rows);
  final fits = !painter.didExceedMaxLines;
  painter.dispose();
  return fits;
}

double _heightOf(String text, TextStyle style, double width) {
  if (text.isEmpty) {
    return 0;
  }
  final painter = _lay(text, style, width);
  final height = painter.height;
  painter.dispose();
  return height;
}

/// [text] in two rows at most. A few words in brackets at its end stay, because they can turn the meaning round:
/// "Jonas: Valencia (not fixed yet)". A long remark is cut like any other text, else it would push the title away.
String _shorten(String text, TextStyle style, double width) {
  if (_fits(text, style, width)) {
    return text;
  }
  final end = RegExp(r' \([^()]{1,24}\)$').stringMatch(text) ?? '';
  final start = text.substring(0, text.length - end.length).characters;
  String cut(int length) => '${start.take(length).toString().trimRight()}…$end';
  var low = 0;
  var high = start.length;
  while (low < high) {
    final middle = (low + high + 1) ~/ 2;
    if (_fits(cut(middle), style, width)) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return cut(low);
}

String _joined(String text, String clause) => '$text${text.endsWith('?') ? ' ' : ' · '}$clause';

/// The clauses in two rows, or null when they need more. A row ends between two clauses, if there is room for that, else
/// at least not between a number and its word: "until / 17:00".
String? _inTwoRows(Iterable<String> clauses, TextStyle style, double width) {
  final rows = [clauses.first];
  for (final clause in clauses.skip(1)) {
    final longer = _joined(rows.last, clause);
    if (_fits(longer, style, width, rows: 1)) {
      rows.last = longer;
    } else {
      rows.add(clause);
    }
  }
  final all = clauses.reduce(_joined);
  final choices = [rows.join('\n'), all.replaceAll(RegExp(r'(?<=\d) | (?=\d)'), '\u00A0'), all];
  return choices.where((text) => _fits(text, style, width)).firstOrNull;
}

/// What of [clauses] finds room in two rows, when all of them do not: the last ones go.
String _shortDetail(List<String> clauses, TextStyle style, double width) {
  // "Who can do it?" with only some of the reasons would say that the others are free.
  final counts = clauses.first.endsWith('?') ? [1] : [for (var count = clauses.length - 1; count > 0; count--) count];
  for (final count in counts) {
    final text = _inTwoRows(clauses.take(count), style, width);
    if (text != null) {
      return text;
    }
  }
  return _shorten(clauses.first, style, width);
}

class _PageLine {
  final String key;
  final bool act;
  final String day;
  final String time;
  final String main;
  final String detail;

  /// Whether no word of the line had to go.
  final bool isWhole;

  const _PageLine({
    required this.key,
    required this.act,
    required this.day,
    required this.time,
    required this.main,
    required this.detail,
    required this.isWhole,
  });

  factory _PageLine.of(BriefLine line, _Look look) {
    // A day without a time stands where the time would be.
    final isDayAlone = line.time.isEmpty && _fits(line.day, look.time, look.timeWidth, rows: 1);
    final main = _shorten(line.main, look.main, look.textWidth);
    final detail = line.detail.isEmpty ? '' : _inTwoRows(line.detail, look.detail, look.textWidth);
    return _PageLine(
      key: line.key,
      act: line.act,
      day: isDayAlone ? '' : line.day,
      time: isDayAlone ? line.day : line.time,
      main: main,
      detail: detail ?? _shortDetail(line.detail, look.detail, look.textWidth),
      isWhole: main == line.main && detail != null,
    );
  }

  double heightIn(_Look look) => math.max(
        _heightOf(day, look.day, look.timeWidth) + _heightOf(time, look.time, look.timeWidth),
        _heightOf(main, look.main, look.textWidth) + _heightOf(detail, look.detail, look.textWidth),
      );
}

/// What of the card finds room.
class _Page {
  final List<_PageLine> lines;
  final String note;

  /// Whether nothing of the card had to go.
  final bool isComplete;

  const _Page(this.lines, this.note, {required this.isComplete});

  /// When the height is short, first the note goes, then the last line, and of a single line the detail.
  factory _Page.fit(BriefCard card, _Look look, double maxHeight) {
    final lines = [for (final line in card.lines) _PageLine.of(line, look)];
    final note = card.note == null ? '' : _shorten(card.note!, look.note, look.textWidth);
    final heights = [for (final line in lines) line.heightIn(look)];
    double heightOf(int count) => heights.take(count).fold(math.max(0, count - 1) * look.lineGap, (sum, height) => sum + height);

    final noteHeight = _heightOf(note, look.note, look.textWidth) + (lines.isEmpty ? 0 : look.lineGap);
    if (heightOf(lines.length) + noteHeight <= maxHeight) {
      return _Page(lines, note, isComplete: lines.every((line) => line.isWhole) && note == (card.note ?? ''));
    }
    if (lines.isEmpty) {
      return const _Page([], '', isComplete: false);
    }
    var count = lines.length;
    while (count > 1 && heightOf(count) > maxHeight) {
      count--;
    }
    return _Page(
      heightOf(count) > maxHeight ? [_PageLine.of(card.lines.first.withoutDetail, look)] : lines.sublist(0, count),
      '',
      isComplete: false,
    );
  }

  bool get isEmpty => lines.isEmpty && note.isEmpty;
}

class _PageView extends StatelessWidget {
  final _Page page;
  final _Look look;

  const _PageView({super.key, required this.page, required this.look});

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final (index, line) in page.lines.indexed)
          Padding(
            padding: EdgeInsets.only(top: index == 0 ? 0 : look.lineGap),
            child: _row(line),
          ),
        Padding(
          padding: EdgeInsets.only(left: look.timeWidth + look.columnGap),
          child: _text(page.note, look.note, look.textWidth, top: page.lines.isEmpty ? 0 : look.lineGap),
        ),
      ],
    );
  }

  Widget _row(_PageLine line) {
    TextStyle toned(TextStyle style) => line.act ? style.copyWith(color: look.accent) : style;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Column(
          children: [
            _text(line.day, toned(look.day), look.timeWidth, align: TextAlign.right),
            _text(line.time, toned(look.time), look.timeWidth, align: TextAlign.right),
          ],
        ),
        SizedBox(width: look.columnGap),
        Column(
          children: [
            _text(line.main, look.main, look.textWidth),
            _text(line.detail, toned(look.detail), look.textWidth),
          ],
        ),
      ],
    );
  }

  Widget _text(String text, TextStyle style, double width, {TextAlign align = TextAlign.left, double top = 0}) {
    return _Fading(
      width: width,
      child: text.isEmpty
          ? const SizedBox.shrink()
          : Container(
              key: ValueKey((text, style.color)),
              width: width,
              padding: EdgeInsets.only(top: top),
              child: Text(
                text,
                style: style,
                textAlign: align,
                maxLines: _maxRows,
                overflow: TextOverflow.ellipsis,
                textScaler: TextScaler.noScaling,
              ),
            ),
    );
  }
}

/// Fades to [child] when it becomes another one. What goes away does not hold the space of what comes.
class _Fading extends StatelessWidget {
  final double width;
  final Widget child;

  const _Fading({required this.width, required this.child});

  @override
  Widget build(BuildContext context) {
    return AnimatedSwitcher(
      duration: briefFade,
      layoutBuilder: (current, previous) => Stack(
        clipBehavior: Clip.none,
        children: [
          for (final old in previous) Positioned(top: 0, left: 0, width: width, child: old),
          if (current != null) current,
        ],
      ),
      child: child,
    );
  }
}
