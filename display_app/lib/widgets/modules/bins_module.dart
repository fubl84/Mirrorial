import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart' show DateFormat;

import '../../layout/layout_helpers.dart';
import '../../models/bin_days.dart';
import '../../services/context_service.dart';
import '../../services/display_preferences.dart';

/// The bins that are collected next, by day. The next day is always there, and the days after it as far as they have room.
/// Nothing moves.
class BinsModule extends ConsumerWidget {
  final ModuleLayoutData? layoutData;
  final Map<String, dynamic>? rootConfig;

  const BinsModule({super.key, this.layoutData, this.rootConfig});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final days = ref.watch(binDaysProvider);
    final hasAsked = ref.watch(contextSnapshotProvider.select((answer) => answer.hasValue));
    final locale = resolveDisplayLocale(rootConfig);
    final isStretched = (layoutData?.align ?? 'stretch') == 'stretch';

    // What fits is measured, and at the start the dates can be there before the font.
    return ListenableBuilder(
      listenable: PaintingBinding.instance.systemFonts,
      builder: (context, _) => LayoutBuilder(
        builder: (context, constraints) {
          final theme = Theme.of(context), room = constraints.biggest;
          if (days == null || days.collections.isEmpty) {
            final text = days == null ? (hasAsked ? 'stale_no_connection' : null) : 'bins_none';
            return text == null ? const SizedBox.shrink() : _Sentence(translateDisplayLabel(text, locale), theme, room);
          }
          final page = _Page.fit([for (final day in days.days.take(_Page.most)) _Day.of(day.day, day.bins, days.until(day.day), locale)], theme, room);
          return _PageView(page, isStretched: isStretched);
        },
      ),
    );
  }
}

/// One day in words.
class _Day {
  final String label;
  final bool isNear; // today or tomorrow
  final List<Collection> bins;

  const _Day({required this.label, required this.isNear, required this.bins});

  factory _Day.of(DateTime day, List<Collection> bins, int days, String locale) => _Day(
        label: switch (days) {
          0 => translateDisplayLabel('today', locale),
          1 => translateDisplayLabel('tomorrow', locale),
          < 7 => DateFormat('EEEE', locale).format(day),
          _ => formatDayAhead(day, locale), // the name alone would be the one of this week
        },
        isNear: days < 2,
        bins: bins,
      );

  String get names => bins.map((bin) => bin.name).join(', ');
}

/// Sizes and colours. The sizes are made for a mirror of 24 inches with 1080 pixels, read from two metres.
class _Look {
  static const _normalFontSetting = 16;

  /// Below this a small letter of a name is under 2.9 mm high, as in the daily brief.
  static const smallest = 0.77;

  final double scale;
  final TextStyle near;
  final TextStyle later;
  final TextStyle name;

  _Look(ThemeData theme, this.scale)
      : near = theme.textTheme.titleMedium!.copyWith(fontSize: 22 * scale, height: 1.2, letterSpacing: 0, color: theme.iconTheme.color),
        later = theme.textTheme.titleMedium!.copyWith(fontSize: 22 * scale, height: 1.2, letterSpacing: 0, color: theme.textTheme.bodyMedium!.color),
        name = theme.textTheme.titleMedium!.copyWith(fontSize: 26 * scale, height: 1.2, letterSpacing: 0);

  /// From the size of the settings down to the smallest one.
  static Iterable<_Look> of(ThemeData theme) sync* {
    var scale = math.max(smallest, theme.textTheme.bodyLarge!.fontSize! / _normalFontSetting);
    for (; scale > smallest; scale *= 0.94) {
      yield _Look(theme, scale);
    }
    yield _Look(theme, smallest);
  }

  TextStyle labelOf(_Day day) => day.isNear ? near : later;

  Size get symbol => Size(22 * scale, 26 * scale);
  double get symbolGap => 10 * scale;
  double get nameLeft => symbol.width + symbolGap;
  double get dayGap => 12 * scale; // so that two rows with two bins each fit into the usual size
  double get columnGap => 24 * scale;
  double get narrowest => 200 * scale; // of a column
}

/// A text in rows of [width]. [isWhole] is false when words of it are missing or one is torn apart.
({Size size, bool isWhole}) _measure(String text, TextStyle style, double width, int rows) {
  final painter = TextPainter(text: TextSpan(text: text, style: style), textDirection: TextDirection.ltr, maxLines: rows, ellipsis: '…')..layout(maxWidth: width);
  final measured = (size: painter.size, isWhole: !painter.didExceedMaxLines && painter.minIntrinsicWidth <= width);
  painter.dispose();
  return measured;
}

const _mostRows = 2; // of a name

/// A day as it is drawn: each bin in a row of its own, or [isShort] with the symbols beside the day and all names in one text.
class _Block {
  final _Day day;
  final bool isShort;
  final int rows; // of the names in the short form
  final Size size;
  final bool isWhole;

  const _Block(this.day, this.size, {required this.isWhole, this.isShort = false, this.rows = 1});

  bool fits(double height) => isWhole && size.height <= height;

  factory _Block.long(_Day day, _Look look, double width) {
    final label = _measure(day.label, look.labelOf(day), width, 1);
    final names = [for (final bin in day.bins) _measure(bin.name, look.name, math.max(0, width - look.nameLeft), _mostRows)];
    return _Block(
      day,
      Size(
        names.fold(label.size.width, (widest, name) => math.max(widest, look.nameLeft + name.size.width)),
        names.fold(label.size.height, (height, name) => height + math.max(name.size.height, look.symbol.height)),
      ),
      isWhole: label.isWhole && names.every((name) => name.isWhole),
    );
  }

  factory _Block.short(_Day day, _Look look, double width, double height) {
    final symbols = day.bins.length * (look.symbol.width + look.symbolGap / 2);
    final label = _measure(day.label, look.labelOf(day), math.max(0, width - symbols), 1);
    final top = math.max(label.size.height, look.symbol.height);
    final rows = math.max(1, ((height - top) / (look.name.fontSize! * look.name.height!)).floor());
    final names = _measure(day.names, look.name, width, rows);
    return _Block(day, Size(math.max(symbols + label.size.width, names.size.width), top + names.size.height), isWhole: label.isWhole && names.isWhole, isShort: true, rows: rows);
  }
}

/// What has room: rows of days, each from left to right.
class _Page {
  static const most = 6; // days

  final _Look look;
  final List<List<_Block>> rows;
  final double columnWidth;
  final double widest;

  _Page(this.look, this.rows, this.columnWidth) : widest = rows.expand((row) => row).fold(0, (widest, block) => math.max(widest, block.size.width));

  /// As large as the settings want it, but the next day must be whole. For that it first gets smaller, then it takes the whole
  /// width, and then its names go into one text.
  factory _Page.fit(List<_Day> days, ThemeData theme, Size room) {
    final looks = _Look.of(theme).toList();
    for (final isShort in [false, true]) {
      for (final isWide in [false, true]) {
        for (final look in looks) {
          final page = _Page._of(days, look, room, isShort: isShort, columns: isWide ? 1 : null);
          if (page.rows.first.first.fits(room.height)) return page;
        }
      }
    }
    // Not even that has room. Then the names are cut, and the symbols still say which bins they are.
    return _Page._of(days, looks.last, room, isShort: true, columns: 1);
  }

  /// The first day, and the days after it until one has no room.
  factory _Page._of(List<_Day> days, _Look look, Size room, {required bool isShort, int? columns}) {
    final perRow = columns ?? ((room.width + look.columnGap) / (look.narrowest + look.columnGap)).floor().clamp(1, days.length);
    final width = (room.width - (perRow - 1) * look.columnGap) / perRow;
    final rows = <List<_Block>>[];
    var top = 0.0, bottom = 0.0; // of the last row

    for (final (index, day) in days.indexed) {
      final isNewRow = index % perRow == 0;
      if (isNewRow && index > 0) top = bottom + look.dayGap;
      final block = isShort ? _Block.short(day, look, width, room.height - top) : _Block.long(day, look, width);
      if (index > 0 && top + block.size.height > room.height) break;
      if (isNewRow) rows.add([]);
      rows.last.add(block);
      bottom = math.max(bottom, top + block.size.height);
      if (index == 0 && !block.fits(room.height)) break; // the next size is tried, so the other days need no measuring
    }
    return _Page(look, rows, width);
  }
}

class _PageView extends StatelessWidget {
  final _Page page;
  final bool isStretched;

  const _PageView(this.page, {required this.isStretched});

  @override
  Widget build(BuildContext context) {
    final look = page.look;
    // At one side or in the middle of its place the text keeps together.
    final width = isStretched ? page.columnWidth : math.min(page.columnWidth, page.widest.ceilToDouble());
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final (index, row) in page.rows.indexed)
          Padding(
            padding: EdgeInsets.only(top: index == 0 ? 0 : look.dayGap),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (final (column, block) in row.indexed)
                  Padding(
                    padding: EdgeInsets.only(left: column == 0 ? 0 : look.columnGap),
                    child: SizedBox(width: width, child: _BlockView(block, look)),
                  ),
              ],
            ),
          ),
      ],
    );
  }
}

class _BlockView extends StatelessWidget {
  final _Block block;
  final _Look look;

  const _BlockView(this.block, this.look);

  @override
  Widget build(BuildContext context) {
    final day = block.day;
    final label = Text(day.label, style: look.labelOf(day), maxLines: 1, overflow: TextOverflow.ellipsis);
    Widget symbol(Collection bin) => CustomPaint(size: look.symbol, painter: _BinPainter(bin.color));

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: block.isShort
          ? [
              Row(children: [
                for (final bin in day.bins) Padding(padding: EdgeInsets.only(right: look.symbolGap / 2), child: symbol(bin)),
                Flexible(child: label),
              ]),
              Text(day.names, style: look.name, maxLines: block.rows, overflow: TextOverflow.ellipsis),
            ]
          : [
              label,
              for (final bin in day.bins)
                Row(children: [
                  symbol(bin),
                  SizedBox(width: look.symbolGap),
                  Expanded(child: Text(bin.name, style: look.name, maxLines: _mostRows, overflow: TextOverflow.ellipsis)),
                ]),
            ],
    );
  }
}

/// A sentence in the place of the days, as large as it fits.
class _Sentence extends StatelessWidget {
  final String text;
  final ThemeData theme;
  final Size room;

  const _Sentence(this.text, this.theme, this.room);

  @override
  Widget build(BuildContext context) {
    final looks = _Look.of(theme).toList();
    final look = looks.firstWhere((look) {
      final measured = _measure(text, look.later, room.width, _mostRows);
      return measured.isWhole && measured.size.height <= room.height;
    }, orElse: () => looks.last);
    return Text(text, style: look.later, maxLines: _mostRows, overflow: TextOverflow.ellipsis);
  }
}

/// A bin on wheels, drawn on a field of 22 x 26.
class _BinPainter extends CustomPainter {
  static final Path _shape = Path.combine(
    PathOperation.difference,
    Path()
      ..addRRect(RRect.fromLTRBR(1, 2.5, 20, 5.7, const Radius.circular(1.4)))
      ..addRRect(RRect.fromLTRBR(18, 3.3, 22, 5, const Radius.circular(0.8)))
      ..moveTo(2.4, 7.2)
      ..lineTo(18.6, 7.2)
      ..lineTo(17.1, 22.4)
      ..quadraticBezierTo(16.9, 24, 15.3, 24)
      ..lineTo(5.7, 24)
      ..quadraticBezierTo(4.1, 24, 3.9, 22.4)
      ..close(),
    Path()..addOval(Rect.fromCircle(center: const Offset(16.2, 21.8), radius: 4)),
  )..addOval(Rect.fromCircle(center: const Offset(16.2, 21.8), radius: 2.9));

  final Color color;

  const _BinPainter(this.color);

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 22, size.height / 26);
    canvas.drawPath(_shape, Paint()..color = color);
  }

  @override
  bool shouldRepaint(_BinPainter old) => old.color != color;
}
