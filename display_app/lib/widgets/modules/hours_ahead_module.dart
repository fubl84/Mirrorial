import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart' show DateFormat;

import '../../layout/layout_helpers.dart';
import '../../models/hours_ahead.dart';
import '../../services/backend_client.dart';
import '../../services/calendar_service.dart';
import '../../services/display_preferences.dart';
import '../../services/hours_ahead_service.dart';
import '../../services/weather_service.dart';
import '../readable_text.dart';
import '../stale_badge.dart';
import '../weather_glyph.dart';

/// The next hours from left to right: the weather of each, and below it what is in the calendars at that time. Nothing moves.
class HoursAheadModule extends ConsumerWidget {
  final ModuleLayoutData? layoutData;
  final Map<String, dynamic>? rootConfig;

  const HoursAheadModule({super.key, this.layoutData, this.rootConfig});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // The town is that of the first weather part. Its name only stands there when the mirror shows several.
    final towns = {
      for (final part in weatherPartsOf(rootConfig))
        if (weatherQuestionOf(part) case final question?) question: weatherNameOf(part),
    };
    final (:hours, :isAsking, :isOld, :dataFrom) = ref.watch(hoursAheadProvider(towns.keys.firstOrNull));
    final locale = resolveDisplayLocale(rootConfig);
    final use24HourFormat = resolveUse24HourFormat(null, rootConfig);
    final isEmpty = !hours.hasWeather && hours.entries.isEmpty;
    if (isEmpty && isAsking) {
      return const SizedBox.shrink();
    }
    if (isEmpty && isOld && dataFrom == null) {
      return Sentence(translateDisplayLabel('stale_no_connection', locale));
    }

    return StaleBadge(
      stale: isOld ? StaleInfo(dataFrom) : null,
      locale: locale,
      use24HourFormat: use24HourFormat,
      hasOwnLine: true,
      // What fits is measured, and at the start the values can be there before the font.
      child: ListenableBuilder(
        listenable: PaintingBinding.instance.systemFonts,
        builder: (context, _) => LayoutBuilder(
          builder: (context, constraints) {
            final page = _Page.fit(
              hours,
              theme: Theme.of(context),
              room: constraints.biggest,
              town: towns.length > 1 ? towns.values.first : '',
              locale: locale,
              use24HourFormat: use24HourFormat,
            );
            return page == null ? Sentence(translateDisplayLabel('hours_none', locale)) : _PageView(page, side: alignmentOf(layoutData?.align)?.x ?? 0);
          },
        ),
      ),
    );
  }
}

/// Sizes and colours. The sizes are made for a mirror of 24 inches with 1080 pixels, read from two metres.
class _Look {
  final double scale;
  final TextStyle quiet; // the hours, and what stands beside the values
  final TextStyle present; // the hour that runs now
  final TextStyle temp;
  final TextStyle rain;
  final TextStyle title;

  _Look(ThemeData theme, this.scale)
      : quiet = _style(theme, 22 * scale, theme.textTheme.bodyMedium!.color),
        present = _style(theme, 22 * scale, theme.iconTheme.color),
        temp = _style(theme, 26 * scale, null).copyWith(height: 1.1),
        rain = _style(theme, 22 * scale, const Color(0xFF60A5FA)),
        title = _style(theme, 22 * scale, null);

  static TextStyle _style(ThemeData theme, double size, Color? color) => theme.textTheme.titleMedium!.copyWith(fontSize: size, height: 1.2, letterSpacing: 0, color: color);

  double get letter => 22 * scale;
  double get line => letter * 1.2;
  double get symbol => 37 * scale;
  double get tempLine => 26 * scale * 1.1;
  double get columnGap => 8 * scale;
  double get bar => 5 * scale;
  double get barRow => line + 2 * scale + bar;
  double get rowGap => 8 * scale;
}

/// One or more hours that share a column.
class _Column {
  static const _likely = 50; // percent

  /// From the best to the worst.
  static const _kinds = ['clear', 'partly_cloudy', 'cloudy', 'fog', 'rain_showers', 'rain', 'snow_showers', 'snow', 'storm'];

  final DateTime start;
  final bool isNewDay;
  final double? temp; // at its beginning
  final WeatherHour? worst;
  final num? rain; // the highest chance, null when it is not likely

  const _Column._(this.start, {required this.isNewDay, this.temp, this.worst, this.rain});

  factory _Column(DateTime start, List<WeatherHour?> hours, {required bool isNewDay}) {
    final known = hours.nonNulls;
    if (known.isEmpty) {
      return _Column._(start, isNewDay: isNewDay);
    }
    final rain = known.map((hour) => hour.rain ?? 0).reduce(math.max);
    return _Column._(
      start,
      isNewDay: isNewDay,
      temp: known.first.temp,
      worst: known.reduce((a, b) => _kinds.indexOf(b.kind) > _kinds.indexOf(a.kind) ? b : a),
      rain: rain >= _likely ? rain : null,
    );
  }

  String label(String locale, {required bool use24HourFormat}) => DateFormat(isNewDay ? 'EEE' : (use24HourFormat ? 'HH:mm' : 'h a'), locale).format(start);
}

/// An entry as it is drawn: a line from its start to its end, and its title above.
typedef _Bar = ({TimedEntry entry, int row, double left, double right, double titleLeft, double titleWidth});

/// What has room.
class _Page {
  static const _leastHours = 4;

  final _Look look;
  final double width;
  final String town; // '' when it does not stand there
  final List<_Column> columns;
  final List<String> labels; // of the columns
  final double? midnight; // from the left
  final bool hasWeather;
  final bool hasRain;
  final List<_Bar> bars;
  final String more; // what has no room, '' when everything has
  final DateTime end;
  final double barsTop;
  final double height;

  const _Page._({
    required this.look,
    required this.width,
    required this.town,
    required this.columns,
    required this.labels,
    required this.midnight,
    required this.hasWeather,
    required this.hasRain,
    required this.bars,
    required this.more,
    required this.end,
    required this.barsTop,
    required this.height,
  });

  double get columnWidth => width / columns.length;
  DateTime get start => columns.first.start;

  double rowTop(int row) => barsTop + row * (look.barRow + look.rowGap);

  /// As large as the settings want it, but with at least one row of entries. For that the letters first get smaller, then the name
  /// of the town goes, and then the chance of rain, which the symbol tells too. A module that is still too low only counts the
  /// entries. Null when there is nothing to show.
  static _Page? fit(HoursAhead hours, {required ThemeData theme, required Size room, required String town, required String locale, required bool use24HourFormat}) {
    double widthOf(String text, TextStyle style) => measureText(text, style, double.infinity, 1).size.width;
    // Not from the values of today, so that a module has the same number of hours every day.
    final usual = _Look(theme, 1);
    final narrowest = usual.columnGap + [widthOf(use24HourFormat ? '00:00' : '12 AM', usual.quiet), widthOf('-88°', usual.temp), widthOf('100 %', usual.rain)].reduce(math.max);
    int columnsAt(double scale) => (room.width / (narrowest * scale)).floor();
    final wanted = columnsAt(1).clamp(_leastHours, HoursAhead.most);

    _Page? tryOut(double scale, {String town = '', bool mayHaveRain = false, bool mayHaveBars = false}) {
      final look = _Look(theme, scale);
      // Large letters: a column stands for two or three hours before there are fewer hours.
      final step = [1, 2, 3].where((step) => math.min(columnsAt(scale), HoursAhead.most ~/ step) * step >= wanted).firstOrNull;
      if (step == null) return null;
      final columns = _columnsOf(hours, math.min(columnsAt(scale), HoursAhead.most ~/ step), step);
      final end = hours.start.add(Duration(hours: columns.length * step));
      final entries = [for (final entry in hours.entries) if (entry.start.isBefore(end)) entry];
      final hasWeather = columns.any((column) => column.worst != null);
      final hasRain = mayHaveRain && columns.any((column) => column.rain != null);

      final top = (town.isEmpty ? 0 : look.line) + look.line + (hasWeather ? look.symbol + look.tempLine : 0) + (hasRain ? look.line : 0);
      final least = entries.isEmpty ? 0.0 : (mayHaveBars ? look.barRow : look.line); // below the weather
      // The entries come a little closer to the weather before the letters get smaller.
      final gap = entries.isEmpty ? 0.0 : (room.height - top - least).clamp(7 * scale, 12 * scale);
      final left = room.height - top - gap + 0.01;
      if (left < least) return null;
      final rows = ((left + look.rowGap) / (look.barRow + look.rowGap)).floor();

      double placeOf(DateTime time) => time.difference(hours.start).inSeconds / end.difference(hours.start).inSeconds * room.width;
      final newDay = columns.where((column) => column.isNewDay).firstOrNull?.start;
      final (bars, hidden) = mayHaveBars ? _barsOf(entries, look, room.width, rows, placeOf, (count) => widthOf(_moreLabel(count, locale), look.quiet)) : (const <_Bar>[], entries.length);
      return _Page._(
        look: look,
        width: room.width,
        town: town,
        columns: columns,
        labels: [for (final column in columns) column.label(locale, use24HourFormat: use24HourFormat)],
        midnight: newDay == null ? null : placeOf(DateTime(newDay.year, newDay.month, newDay.day)),
        hasWeather: hasWeather,
        hasRain: hasRain,
        bars: bars,
        more: hidden == 0 ? '' : (mayHaveBars ? _moreLabel(hidden, locale) : '$hidden ${translateDisplayLabel(hidden == 1 ? 'event' : 'events', locale)}'),
        end: end,
        barsTop: top + gap,
        height: top + gap + (bars.isEmpty ? least : (bars.map((bar) => bar.row).reduce(math.max) + 1) * (look.barRow + look.rowGap) - look.rowGap),
      );
    }

    _Page? find() {
      final scales = readableScales(theme).toList();
      for (final (town, rain, bars) in [(town, true, true), ('', true, true), ('', false, true), ('', true, false), ('', false, false)]) {
        for (final scale in scales) {
          if (tryOut(scale, town: town, mayHaveRain: rain, mayHaveBars: bars) case final page?) return page;
        }
      }
      // Lower than the settings page makes it, as at Christmas above the landscape. Then nothing is left out and everything is small.
      for (var scale = scales.last; scale > 0.05; scale *= 0.9) {
        if (tryOut(scale) case final page?) return page;
      }
      return null;
    }

    final page = find();
    return page == null || (!page.hasWeather && page.bars.isEmpty && page.more.isEmpty) ? null : page;
  }

  static String _moreLabel(int count, String locale) => '+$count ${translateDisplayLabel('more', locale)}';

  static List<_Column> _columnsOf(HoursAhead hours, int count, int step) {
    final starts = [for (var index = 0; index < count; index += 1) hours.start.add(Duration(hours: index * step))];
    return [
      for (final (index, start) in starts.indexed)
        _Column(start, hours.weather.sublist(index * step, (index + 1) * step), isNewDay: index > 0 && starts[index - 1].day != start.day),
    ];
  }

  /// The entries in at most [rows] rows, and how many have no room. Each goes into the first row in which it touches no other, and
  /// its title counts too. When the rows do not suffice, titles are cut before an entry is left out.
  static (List<_Bar>, int) _barsOf(List<TimedEntry> entries, _Look look, double width, int rows, double Function(DateTime) placeOf, double Function(int) moreWidth) {
    final spans = [
      for (final entry in entries)
        if ((math.max(0.0, placeOf(entry.start)), math.min(width, placeOf(entry.end)) - look.rowGap / 2) case (final left, final right))
          (
            entry: entry,
            left: math.min(left, width - look.bar),
            right: math.max(right, math.min(left, width - look.bar) + look.bar), // one without a length can be seen too
            title: measureText(entry.title, look.title, double.infinity, 1).size.width.ceilToDouble(),
          ),
    ];

    (List<_Bar>, int) pack(double titleRoom, {double reserved = 0}) {
      final all = [for (var row = 0; row < rows; row += 1) <({TimedEntry entry, double left, double right, double barLeft, double barRight, double title})>[]];
      // How far a title may go. At the right edge it moves to the left until it has its room.
      double edgeOf(int row) => row == rows - 1 ? width - reserved : width;
      var hidden = 0;
      for (final (:entry, :left, :right, :title) in spans) {
        final row = Iterable<int>.generate(rows).where((row) {
          final titleWidth = math.min(title, math.min(titleRoom, edgeOf(row)));
          final from = math.min(left, edgeOf(row) - titleWidth), to = math.max(right, from + titleWidth);
          return all[row].every((other) => other.right + look.columnGap <= from || other.left >= to + look.columnGap);
        }).firstOrNull;
        if (row == null) {
          hidden += 1;
          continue;
        }
        final titleWidth = math.min(title, math.min(titleRoom, edgeOf(row)));
        final from = math.min(left, edgeOf(row) - titleWidth);
        all[row].add((entry: entry, left: from, right: math.max(right, from + titleWidth), barLeft: left, barRight: right, title: title));
      }

      final bars = <_Bar>[];
      for (final (row, places) in all.indexed) {
        places.sort((a, b) => a.left.compareTo(b.left));
        var from = 0.0; // the end of what is on the left
        for (final (index, place) in places.indexed) {
          final to = index + 1 < places.length ? places[index + 1].left - look.columnGap : edgeOf(row);
          final titleLeft = math.max(from, math.min(place.barLeft, edgeOf(row) - place.title));
          final titleWidth = math.min(place.title, to - titleLeft);
          bars.add((entry: place.entry, row: row, left: place.barLeft, right: place.barRight, titleLeft: titleLeft, titleWidth: titleWidth));
          from = math.max(place.barRight, titleLeft + titleWidth) + look.columnGap;
        }
      }
      return (bars, hidden);
    }

    const letters = [double.infinity, 14.0, 8.0, 4.0];
    for (final count in letters) {
      final (bars, hidden) = pack(count * look.letter);
      if (hidden == 0) return (bars, 0);
    }
    return pack(letters.last * look.letter, reserved: moreWidth(entries.length) + look.columnGap);
  }
}

class _PageView extends StatelessWidget {
  final _Page page;

  /// Where the weather of an hour stands in its column: -1 is left, 0 the middle and 1 right. In the middle the space beside the
  /// first hour is as wide as that beside the last one.
  final double side;

  const _PageView(this.page, {required this.side});

  @override
  Widget build(BuildContext context) {
    final look = page.look, columnsTop = page.town.isEmpty ? 0.0 : look.line;
    final fallback = Theme.of(context).iconTheme.color!;
    Widget aside(Widget child) => Align(alignment: Alignment(side, -1), child: child);
    Widget line(String text, TextStyle style, {double? height}) => SizedBox(height: height ?? look.line, child: Text(text, style: style, maxLines: 1, softWrap: false, overflow: TextOverflow.ellipsis));

    return SizedBox(
      width: page.width,
      height: page.height,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          if (page.town.isNotEmpty) Positioned(left: 0, top: 0, width: page.width, child: aside(line(page.town, look.quiet))),
          if (page.midnight case final midnight?)
            Positioned(left: midnight - look.columnGap / 2, top: columnsTop, bottom: 0, width: 1, child: const ColoredBox(color: Colors.white30)),
          for (final (index, column) in page.columns.indexed)
            Positioned(
              left: index * page.columnWidth,
              top: columnsTop,
              width: page.columnWidth,
              child: Column(
                crossAxisAlignment: switch (side) { < 0 => CrossAxisAlignment.start, > 0 => CrossAxisAlignment.end, _ => CrossAxisAlignment.center },
                children: [
                  line(page.labels[index], index == 0 || column.isNewDay ? look.present : look.quiet),
                  if (column.worst case (:final kind, :final isNight, start: _, temp: _, rain: _)?) ...[
                    StaticWeatherGlyph(kind: kind, isNight: isNight, size: look.symbol),
                    line('${column.temp!.round()}°', look.temp, height: look.tempLine),
                    if (page.hasRain && column.rain != null) line('${column.rain!.round()} %', look.rain),
                  ],
                ],
              ),
            ),
          for (final (:entry, :row, :left, :right, :titleLeft, :titleWidth) in page.bars) ...[
            Positioned(left: titleLeft, top: page.rowTop(row), width: titleWidth, child: line(entry.title, look.title)),
            Positioned(
              left: left,
              top: page.rowTop(row) + look.barRow - look.bar,
              width: right - left,
              height: look.bar,
              child: DecoratedBox(decoration: _barOf(parseCalendarColor(entry.color, fallback), right - left, isOpenLeft: entry.start.isBefore(page.start), isOpenRight: entry.end.isAfter(page.end))),
            ),
          ],
          if (page.more.isNotEmpty) Positioned(left: 0, right: 0, top: page.height - (page.bars.isEmpty ? look.line : look.barRow), child: Align(alignment: Alignment(page.bars.isEmpty ? side : 1, -1), child: line(page.more, look.quiet))),
        ],
      ),
    );
  }

  /// It fades out where the entry goes on outside of these hours.
  BoxDecoration _barOf(Color color, double width, {required bool isOpenLeft, required bool isOpenRight}) {
    final fade = math.min(0.4, 28 * page.look.scale / width);
    final gone = color.withValues(alpha: 0);
    return BoxDecoration(
      borderRadius: BorderRadius.circular(page.look.bar / 2),
      gradient: LinearGradient(colors: [isOpenLeft ? gone : color, color, color, isOpenRight ? gone : color], stops: [0, fade, 1 - fade, 1]),
    );
  }
}
