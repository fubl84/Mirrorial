import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../layout/layout_helpers.dart';
import '../../models/departures.dart';
import '../../services/departures_service.dart';
import '../../services/display_preferences.dart';
import '../readable_text.dart';
import '../stale_badge.dart';

/// What leaves at a stop: the line, where it goes, and in how many minutes. Nothing moves.
class DeparturesModule extends ConsumerWidget {
  final Map<String, dynamic> config;
  final ModuleLayoutData? layoutData;
  final Map<String, dynamic>? rootConfig;

  const DeparturesModule({super.key, required this.config, this.layoutData, this.rootConfig});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final locale = resolveDisplayLocale(rootConfig);
    final use24HourFormat = resolveUse24HourFormat(null, rootConfig);
    final question = departuresQuestionOf(config);
    if (question == null) {
      return Sentence(translateDisplayLabel('departures_no_stop', locale));
    }
    final (:rows, :isAsking, :stale) = ref.watch(departuresProvider(question));
    if (rows.isEmpty) {
      if (isAsking) return const SizedBox.shrink();
      return Sentence(translateDisplayLabel(stale == null ? 'departures_none' : 'stale_no_connection', locale));
    }

    return StaleBadge(
      stale: stale,
      locale: locale,
      use24HourFormat: use24HourFormat,
      hasOwnLine: true,
      // What fits is measured, and at the start the answer can be there before the font.
      child: ListenableBuilder(
        listenable: PaintingBinding.instance.systemFonts,
        builder: (context, _) => LayoutBuilder(
          builder: (context, constraints) {
            final page = _Page.fit(
              rows,
              theme: Theme.of(context),
              room: constraints.biggest,
              stop: '${(config['stop'] as Map)['name']}',
              walkMinutes: (config['walkMinutes'] as num?)?.toInt() ?? 0,
              words: _Words(locale, use24HourFormat: use24HourFormat),
            );
            return page == null ? const SizedBox.shrink() : _PageView(page, isStretched: (layoutData?.align ?? 'stretch') == 'stretch');
          },
        ),
      ),
    );
  }
}

class _Words {
  final String locale;
  final bool use24HourFormat;

  const _Words(this.locale, {required this.use24HourFormat});

  String operator [](String key) => translateDisplayLabel('departures_$key', locale);

  String clock(DateTime time) => formatClockTime(time.toLocal(), locale, use24HourFormat: use24HourFormat);

  String wait(DepartureRow row) => switch (row.minutes) {
        _ when row.isCancelled => this['cancelled'],
        null => clock(row.at),
        0 => this['now'],
        final minutes => this['in'].replaceFirst('#', '$minutes'),
      };

  /// What stands before the time. [isPlanSaid] when a line below all of them says that nobody knows of delays.
  String mark(DepartureRow row, {required bool isPlanSaid}) {
    if (row.isCancelled) return clock(row.planned);
    if (!row.isLive) return isPlanSaid ? '' : this['planned'];
    return row.delay == 0 ? '' : '${row.delay > 0 ? '+' : '−'}${row.delay.abs()}';
  }
}

/// Sizes and colours. The sizes are made for a mirror of 24 inches with 1080 pixels, read from two metres.
class _Look {
  final double scale;
  final TextStyle normal;
  final TextStyle quiet;
  final TextStyle next; // the first one that can be reached
  final TextStyle late;
  final TextStyle cancelled;
  final Color missed;

  _Look(ThemeData theme, this.scale)
      : normal = _style(theme, scale, null),
        quiet = _style(theme, scale, theme.textTheme.bodyMedium!.color),
        next = _style(theme, scale, theme.iconTheme.color).copyWith(fontWeight: FontWeight.w700),
        late = _style(theme, scale, const Color(0xFFFBBF24)),
        cancelled = _style(theme, scale, const Color(0xFFF87171)),
        missed = theme.textTheme.bodyMedium!.color!.withValues(alpha: 0.7);

  static TextStyle _style(ThemeData theme, double scale, Color? color) => theme.textTheme.titleMedium!.copyWith(fontSize: 22 * scale, height: 1.2, letterSpacing: 0, color: color);

  double get letter => 22 * scale;
  double get line => letter * 1.2;
  double get rowGap => 8 * scale;
  double get columnGap => 12 * scale;
  double get mostLine => 3.5 * letter;
}

/// A row as it is drawn.
class _Row {
  final DepartureRow row;
  final String wait;
  final String mark;
  final bool isNext;
  final bool isMissed;

  const _Row(this.row, {required this.wait, required this.mark, required this.isNext, required this.isMissed});

  TextStyle lineStyle(_Look look) => (isNext ? look.next : look.normal).copyWith(fontWeight: FontWeight.w700);
  TextStyle endStyle(_Look look) => row.isCancelled ? look.quiet : (isNext ? look.next : look.normal);
  TextStyle markStyle(_Look look) => row.isLive ? look.late : look.quiet;

  /// A time that is only planned is quieter than one that somebody has seen.
  TextStyle waitStyle(_Look look) => row.isCancelled ? look.cancelled : (isNext ? look.next : (row.isLive ? look.normal : look.quiet));
}

/// What has room.
class _Page {
  static const _enough = 3; // rows, for which the letters get smaller
  static const _roomForMissed = 4; // rows

  final _Look look;
  final String stop; // '' when it does not stand there
  final List<_Row> rows;
  final String note; // below the rows, '' when there is nothing to say
  final String Function(DepartureRow) platformOf;
  final ({double line, double platform, double mark, double wait}) widths; // 0 for a column that is not there
  final double width;

  const _Page._({required this.look, required this.stop, required this.rows, required this.note, required this.platformOf, required this.widths, required this.width});

  /// As large as the settings want it, but with three rows when there are so many. For that the letters first get smaller, and then
  /// the name of the stop goes. A part that is still too small cuts more of the directions, and then it shows two rows or one.
  static _Page? fit(List<DepartureRow> all, {required ThemeData theme, required Size room, required String stop, required int walkMinutes, required _Words words}) {
    double widthOf(String text, TextStyle style) => text.isEmpty ? 0 : measureText(text, style, double.infinity, 1).size.width.ceilToDouble();
    bool canReach(DepartureRow row) => (row.minutes ?? 60) >= walkMinutes;
    final ahead = [for (final row in all) if (canReach(row)) row];
    final missed = [for (final row in all) if (!canReach(row) && !row.isCancelled) row].lastOrNull;
    // The last one that is too close says why the next one is not in the first row. Without it there would be nothing at all.
    List<DepartureRow> firstOf(int count) => [if (missed != null && (count >= _roomForMissed || ahead.isEmpty)) missed, ...ahead].take(count).toList();
    final next = walkMinutes == 0 ? null : ahead.where((row) => !row.isCancelled).firstOrNull;

    // [letters] is how wide the place for the direction is at least, in heights of a letter. Four are seven or eight letters.
    _Page? tryOut(double scale, {bool hasStop = false, required int least, double letters = 3}) {
      final look = _Look(theme, scale), lineHeight = look.line + look.rowGap;
      final height = room.height + look.rowGap + 0.01 - (hasStop ? lineHeight : 0);
      final count = (height / lineHeight).floor();
      final wanted = math.min(least, firstOf(_roomForMissed).length);
      if (count < math.max(1, wanted)) return null;

      // One line for all of them, or a word in each row.
      final isPlanSaid = firstOf(count).every((row) => !row.isLive) && count > math.min(_enough, firstOf(count).length);
      final note = isPlanSaid ? words['all_planned'] : '';
      final rows = [
        for (final row in firstOf(isPlanSaid ? count - 1 : count))
          _Row(row, wait: words.wait(row), mark: words.mark(row, isPlanSaid: isPlanSaid), isNext: row == next, isMissed: !canReach(row)),
      ];
      double widest(double Function(_Row) of) => rows.map(of).reduce(math.max);
      final line = math.min(look.mostLine, widest((row) => widthOf(row.row.line, row.lineStyle(look))));
      final mark = widest((row) => widthOf(row.mark, row.markStyle(look))), wait = widest((row) => widthOf(row.wait, row.waitStyle(look)));
      final end = widest((row) => widthOf(row.row.to, row.endStyle(look)));
      final taken = line + mark + wait + look.columnGap * (mark > 0 ? 3 : 2);
      if (taken + math.min(end, letters * look.letter) > room.width) return null;

      String platformOf(DepartureRow row) => row.platform.isEmpty || row.isCancelled ? '' : words['platform'].replaceFirst('#', row.platform);
      final platform = widest((row) => widthOf(platformOf(row.row), look.quiet));
      final hasPlatform = platform > 0 && taken + end + look.columnGap + platform <= room.width;
      return _Page._(
        look: look,
        stop: hasStop ? stop : '',
        rows: rows,
        note: note,
        platformOf: hasPlatform ? platformOf : (_) => '',
        widths: (line: line, platform: hasPlatform ? platform : 0, mark: mark, wait: wait),
        width: math.min(room.width, [taken + end + (hasPlatform ? look.columnGap + platform : 0), if (hasStop) widthOf(stop, look.quiet), widthOf(note, look.quiet)].reduce(math.max)),
      );
    }

    final scales = readableScales(theme).toList();
    for (final (hasStop, least, letters) in [(true, _enough, 4.0), (false, _enough, 4.0), (false, _enough, 3.0), (false, 2, 3.0), (false, 1, 3.0)]) {
      for (final scale in scales) {
        if (tryOut(scale, hasStop: hasStop, least: least, letters: letters) case final page?) return page;
      }
    }
    // Lower than the settings page makes it, as at Christmas above the landscape.
    for (var scale = scales.last; scale > 0.05; scale *= 0.9) {
      if (tryOut(scale, least: 1) case final page?) return page;
    }
    return null;
  }
}

class _PageView extends StatelessWidget {
  final _Page page;
  final bool isStretched;

  const _PageView(this.page, {required this.isStretched});

  @override
  Widget build(BuildContext context) {
    final look = page.look, widths = page.widths;
    Widget text(String text, TextStyle style, {TextAlign? align}) => Text(text, style: style, textAlign: align, maxLines: 1, softWrap: false, overflow: TextOverflow.ellipsis);
    Widget rowOf(_Row row) {
      Widget cell(String content, TextStyle style, {TextAlign? align}) => text(content, row.isMissed ? style.copyWith(color: look.missed) : style, align: align);
      Widget atRight(double width, String content, TextStyle style) => Padding(
            padding: EdgeInsets.only(left: look.columnGap),
            child: SizedBox(width: width, child: cell(content, style, align: TextAlign.right)),
          );
      return Row(children: [
        SizedBox(width: widths.line, child: cell(row.row.line, row.lineStyle(look))),
        SizedBox(width: look.columnGap),
        Expanded(child: cell(row.row.to, row.endStyle(look))),
        if (widths.platform > 0) atRight(widths.platform, page.platformOf(row.row), look.quiet),
        if (widths.mark > 0) atRight(widths.mark, row.mark, row.markStyle(look)),
        atRight(widths.wait, row.wait, row.waitStyle(look)),
      ]);
    }

    final lines = [
      if (page.stop.isNotEmpty) text(page.stop, look.quiet),
      ...page.rows.map(rowOf),
      if (page.note.isNotEmpty) text(page.note, look.quiet),
    ];
    return SizedBox(
      width: isStretched ? null : page.width, // at one side or in the middle of its place it keeps together
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final (index, line) in lines.indexed) Padding(padding: EdgeInsets.only(top: index == 0 ? 0 : look.rowGap), child: SizedBox(height: look.line, child: line)),
        ],
      ),
    );
  }
}
