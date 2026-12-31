import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../models/air.dart';
import '../../services/air_service.dart';
import '../../services/backend_client.dart';
import '../../services/display_preferences.dart';
import '../readable_text.dart';
import '../stale_badge.dart';

/// Pollen, UV and air: what is raised today, and one calm line when nothing is. It is drawn again only when one of its lines
/// changes.
class AirModule extends ConsumerWidget {
  final Map<String, dynamic> config;
  final Map<String, dynamic>? rootConfig;

  const AirModule({super.key, required this.config, this.rootConfig});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final words = _Words(resolveDisplayLocale(rootConfig), use24HourFormat: resolveUse24HourFormat(null, rootConfig));
    final question = airQuestionOf(rootConfig);
    if (question == null) {
      return Sentence(translateDisplayLabel('weather_no_place', words.locale));
    }
    final report = ref.watch(airProvider(question).select((answer) => switch (answer.valueOrNull) {
          null => null,
          final result => AirReport.of(config, result.value.day, whyNot: result.value.whyNot, isAway: result.stale != null),
        }));
    if (report == null) {
      return const SizedBox.shrink();
    }
    if (report.whyNot case final whyNot?) {
      return Sentence(translateDisplayLabel(whyNot, words.locale));
    }

    return StaleBadge(
      stale: report.oldFrom == null ? null : StaleInfo(report.oldFrom),
      locale: words.locale,
      use24HourFormat: words.use24HourFormat,
      hasOwnLine: true,
      // What fits is measured, and at the start the answer can be there before the font.
      child: ListenableBuilder(
        listenable: PaintingBinding.instance.systemFonts,
        builder: (context, _) => LayoutBuilder(
          builder: (context, constraints) {
            final theme = Theme.of(context), room = constraints.biggest;
            if (report.raised.isEmpty) {
              return CalmLine([words.nothingRaised(report.looked)], room: room);
            }
            final page = _Page.fit(report.raised, theme: theme, room: room, words: words);
            return page == null ? const SizedBox.shrink() : _PageView(page);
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

  String operator [](String key) => translateDisplayLabel('air_$key', locale);

  String nameOf(AirItem item) => item.value == null ? this[item.what] : '${this[item.what]} ${item.value}';

  /// UV says when and not how much: that is the number.
  String stateOf(AirItem item) => switch (item.at) {
        null => this[item.level],
        _ when item.isNow => this['now'],
        final at => this['around'].replaceFirst('#', formatClockTime(at.toLocal(), locale, use24HourFormat: use24HourFormat)),
      };

  String more(int count) => '+$count ${translateDisplayLabel('more', locale)}';

  /// "Pollen, UV und Luft unauffällig". It names what was looked at and nothing else.
  String nothingRaised(List<String> looked) {
    // In German every noun is large, in English only the first word.
    final names = [for (final (index, what) in looked.indexed) index == 0 || what == 'uv' || locale == 'de' ? this[what] : this[what].toLowerCase()];
    final all = names.length < 2 ? names.join() : '${names.take(names.length - 1).join(', ')} ${this['and']} ${names.last}';
    return this[names.length == 1 ? 'one_calm' : 'many_calm'].replaceFirst('#', all);
  }
}

/// Sizes and colours. The sizes are made for a mirror of 24 inches with 1080 pixels, read from two metres.
class _Look {
  final double scale;
  final TextStyle normal;
  final TextStyle quiet;
  final TextStyle high;

  _Look(ThemeData theme, this.scale)
      : normal = _style(theme, scale, null),
        quiet = _style(theme, scale, theme.textTheme.bodyMedium!.color),
        high = _style(theme, scale, const Color(0xFFFBBF24));

  static TextStyle _style(ThemeData theme, double scale, Color? color) => theme.textTheme.titleMedium!.copyWith(fontSize: 22 * scale, height: 1.2, letterSpacing: 0, color: color);

  double get letter => 22 * scale;
  double get line => letter * 1.2;
  double get icon => letter * 1.15;
  double get rowGap => 8 * scale;
  double get columnGap => 10 * scale;
}

typedef _Row = ({IconData icon, String name, String state, bool isHigh});

IconData _iconOf(String what) => switch (what) {
      'alder' || 'birch' || 'olive' => Icons.park_rounded,
      'uv' => Icons.wb_sunny_rounded,
      'air' => Icons.air_rounded,
      _ => Icons.grass_rounded,
    };

/// What has room.
class _Page {
  final _Look look;
  final List<_Row> rows;
  final String more; // '' when everything stands there

  const _Page._({required this.look, required this.rows, required this.more});

  /// As large as the settings want it. When there are too many lines the letters get smaller, and then the last ones, which are the
  /// least important, are only counted.
  static _Page? fit(List<AirItem> raised, {required ThemeData theme, required Size room, required _Words words}) {
    double widthOf(String text, TextStyle style) => measureText(text, style, double.infinity, 1).size.width.ceilToDouble();

    _Page? tryOut(double scale, {bool canCount = false}) {
      final look = _Look(theme, scale);
      final most = ((room.height + look.rowGap + 0.01) / (look.line + look.rowGap)).floor();
      if (most < (canCount ? 1 : raised.length)) return null;
      final isWhole = raised.length <= most;
      final hasOwnLine = !isWhole && most > 1;
      final shown = raised.take(isWhole ? raised.length : (hasOwnLine ? most - 1 : 1)).toList();
      final more = isWhole ? '' : words.more(raised.length - shown.length);
      final rows = <_Row>[
        for (final item in shown)
          (icon: _iconOf(item.what), name: words.nameOf(item), state: [words.stateOf(item), if (!isWhole && !hasOwnLine) more].join(', '), isHigh: item.isHigh),
      ];
      final fits = rows.every((row) => look.icon + widthOf(row.name, look.normal) + widthOf(row.state, look.normal) + 2 * look.columnGap <= room.width);
      return fits ? _Page._(look: look, rows: rows, more: hasOwnLine ? more : '') : null;
    }

    final scales = readableScales(theme).toList();
    for (final canCount in [false, true]) {
      for (final scale in scales) {
        if (tryOut(scale, canCount: canCount) case final page?) return page;
      }
    }
    // Smaller than the settings page makes it, as at Christmas above the landscape.
    for (var scale = scales.last; scale > 0.05; scale *= 0.9) {
      if (tryOut(scale, canCount: true) case final page?) return page;
    }
    return null;
  }
}

class _PageView extends StatelessWidget {
  final _Page page;

  const _PageView(this.page);

  @override
  Widget build(BuildContext context) {
    final look = page.look;
    Widget text(String text, TextStyle style) => Text(text, style: style, maxLines: 1, softWrap: false);
    final lines = [
      for (final (:icon, :name, :state, :isHigh) in page.rows)
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: look.icon, color: (isHigh ? look.high : look.quiet).color),
            SizedBox(width: look.columnGap),
            text(name, isHigh ? look.normal : look.quiet),
            SizedBox(width: look.columnGap),
            text(state, isHigh ? look.high : look.quiet),
          ],
        ),
      if (page.more.isNotEmpty) text(page.more, look.quiet),
    ];
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final (index, line) in lines.indexed) Padding(padding: EdgeInsets.only(top: index == 0 ? 0 : look.rowGap), child: SizedBox(height: look.line, child: line)),
      ],
    );
  }
}
