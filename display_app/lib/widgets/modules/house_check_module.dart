import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../models/house_check.dart';
import '../../services/display_preferences.dart';
import '../../services/ha_service.dart';
import '../readable_text.dart';

/// What is open, unlocked or on, for somebody who leaves the house. One calm line when there is nothing. It only looks and never
/// switches anything, and it is drawn again only when one of its lines changes.
class HouseCheckModule extends ConsumerWidget {
  final Map<String, dynamic> config;
  final Map<String, dynamic>? rootConfig;

  const HouseCheckModule({super.key, required this.config, this.rootConfig});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final words = _Words(resolveDisplayLocale(rootConfig));
    final chosen = parseConfiguredHAEntities(config);
    final check = ref.watch(haProvider.select((home) => HouseCheck.of(chosen, home)));
    if (check.whyNot case final whyNot?) {
      return Sentence(translateDisplayLabel(whyNot, words.locale));
    }

    // What fits is measured, and at the start the answer can be there before the font.
    return ListenableBuilder(
      listenable: PaintingBinding.instance.systemFonts,
      builder: (context, _) => LayoutBuilder(
        builder: (context, constraints) {
          final theme = Theme.of(context), room = constraints.biggest;
          if (check.isInOrder) {
            return _AllInOrder([words.allInOrder(check.things), words.countInOrder(check.things.length)], theme: theme, room: room);
          }
          final page = _Page.fit(check, theme: theme, room: room, words: words);
          return page == null ? const SizedBox.shrink() : _PageView(page);
        },
      ),
    );
  }
}

class _Words {
  static const _closing = [HouseKind.window, HouseKind.door, HouseKind.garage, HouseKind.gate, HouseKind.blind, HouseKind.awning, HouseKind.curtain, HouseKind.cover, HouseKind.opening];
  static const _switching = [HouseKind.light, HouseKind.device];
  static const _alarms = [HouseKind.smoke, HouseKind.carbonMonoxide, HouseKind.gas, HouseKind.water];

  final String locale;

  const _Words(this.locale);

  String operator [](String key) => translateDisplayLabel('house_$key', locale);

  String _noun(String kind, int count) => this['${count == 1 ? 'one' : 'many'}_$kind'];
  String _counted(String kind, int count) => '$count ${_noun(kind, count)}';

  String nameOf(HouseLine line) {
    final (:thing, :count) = line;
    if (count == 1 && thing.name.isNotEmpty) return thing.name;
    // A lamp that does not answer is no sensor.
    return _counted(thing.kind?.name ?? (thing.isSensor ? 'sensor' : 'device'), count);
  }

  String stateOf(HouseLine line) => this[line.count > 1 && line.thing.state == HouseState.silent ? 'silent_many' : line.thing.state.name];

  String more(int count) => '+$count ${translateDisplayLabel('more', locale)}';

  /// "Fenster und Türen zu, abgeschlossen, Lichter aus". It names what was looked at and nothing else: whoever has only chosen the
  /// windows must not read that everything is closed.
  String allInOrder(List<HouseThing> things) {
    List<HouseThing> of(HouseKind kind) => things.where((thing) => thing.kind == kind).toList();
    String nameAll(List<HouseKind> kinds) {
      final names = [
        for (final kind in kinds)
          if (of(kind) case final all when all.isNotEmpty)
            // "Devices off" would say too much about a house with only its stove in the list.
            switch (kind) { HouseKind.device => all.length == 1 ? all.single.name : _counted(kind.name, all.length), _ => _noun(kind.name, all.length) },
      ];
      return names.length < 2 ? names.join() : '${names.take(names.length - 1).join(', ')} ${this['and']} ${names.last}';
    }

    final closed = nameAll(_closing), off = nameAll(_switching);
    final parts = [
      if (closed.isNotEmpty) this['closed'].replaceFirst('#', closed),
      if (of(HouseKind.lock).isNotEmpty) this['locked'],
      if (off.isNotEmpty) this['off'].replaceFirst('#', off),
    ];
    // That nothing burns is no news, unless it is all that somebody wants to know.
    return _asSentence(parts.isNotEmpty ? parts : [for (final kind in _alarms) if (of(kind).isNotEmpty) this['no_${kind.name}']]);
  }

  /// For a part that is too small for all the names.
  String countInOrder(int count) => this['all_fine'].replaceFirst('#', '$count');

  static String _asSentence(List<String> parts) {
    final text = parts.join(', ');
    return text.replaceRange(0, 1, text[0].toUpperCase());
  }
}

/// Sizes and colours. The sizes are made for a mirror of 24 inches with 1080 pixels, read from two metres.
class _Look {
  final double scale;
  final TextStyle normal;
  final TextStyle quiet;

  _Look(ThemeData theme, this.scale)
      : normal = _style(theme, scale, null),
        quiet = _style(theme, scale, theme.textTheme.bodyMedium!.color);

  static TextStyle _style(ThemeData theme, double scale, Color? color) => theme.textTheme.titleMedium!.copyWith(fontSize: 22 * scale, height: 1.2, letterSpacing: 0, color: color);

  double get letter => 22 * scale;
  double get line => letter * 1.2;
  double get icon => letter * 1.15;
  double get rowGap => 8 * scale;
  double get columnGap => 10 * scale;

  TextStyle nameStyle(HouseRank rank) => rank == HouseRank.urgent ? stateStyle(rank) : normal;

  /// The colour only says once more what the words say.
  TextStyle stateStyle(HouseRank rank) => switch (rank) {
        HouseRank.urgent => normal.copyWith(color: const Color(0xFFF87171), fontWeight: FontWeight.w700),
        HouseRank.unlocked || HouseRank.open => normal.copyWith(color: const Color(0xFFFBBF24)),
        _ => quiet,
      };
}

IconData _iconOf(HouseThing thing) => switch (thing.kind) {
      null => Icons.sensors_off_rounded,
      HouseKind.smoke => Icons.local_fire_department_rounded,
      HouseKind.carbonMonoxide || HouseKind.gas => Icons.warning_rounded,
      HouseKind.water => Icons.water_drop_rounded,
      HouseKind.lock => Icons.lock_open_rounded,
      HouseKind.door || HouseKind.opening => Icons.meeting_room_rounded,
      HouseKind.garage => Icons.garage_rounded,
      HouseKind.gate => Icons.fence_rounded,
      HouseKind.window => Icons.window_rounded,
      HouseKind.awning => Icons.beach_access_rounded,
      HouseKind.blind || HouseKind.cover => Icons.blinds_rounded,
      HouseKind.curtain => Icons.curtains_rounded,
      HouseKind.device => Icons.power_settings_new_rounded,
      HouseKind.light => Icons.lightbulb_rounded,
    };

typedef _Row = ({IconData icon, String name, String state, HouseRank rank});

/// What has room.
class _Page {
  /// What is drawn together before a line is lost. The names of the lamps go first.
  static const _together = [<HouseKind>{}, {HouseKind.light}, {HouseKind.light, HouseKind.device}];
  static const _leastName = 4.0; // heights of a letter, these are seven or eight letters

  final _Look look;
  final List<_Row> rows;
  final String more; // '' when everything stands there
  final HouseRank moreRank; // of the most important one that is only counted

  const _Page._({required this.look, required this.rows, required this.more, required this.moreRank});

  /// As large as the settings want it. When there are too many lines, the lamps are drawn together, then the letters get smaller, and
  /// at last the least important lines are only counted.
  static _Page? fit(HouseCheck check, {required ThemeData theme, required Size room, required _Words words}) {
    double widthOf(String text, TextStyle style) => measureText(text, style, double.infinity, 1).size.width.ceilToDouble();

    _Page? tryOut(double scale, {required Set<HouseKind> together, bool canCount = false}) {
      final look = _Look(theme, scale), lines = check.lines(together: together);
      final most = ((room.height + look.rowGap + 0.01) / (look.line + look.rowGap)).floor();
      if (most < (canCount ? 1 : lines.length)) return null;
      final shown = lines.take(lines.length <= most ? lines.length : math.max(1, most - 1)).toList();
      final rest = lines.skip(shown.length);
      final hidden = rest.fold(0, (sum, line) => sum + line.count);
      final more = hidden == 0 ? '' : words.more(hidden);
      final hasOwnLine = shown.length < most;
      final rows = <_Row>[
        for (final line in shown)
          (icon: _iconOf(line.thing), name: words.nameOf(line), state: [words.stateOf(line), if (!hasOwnLine && hidden > 0) more].join(', '), rank: line.thing.state.rank),
      ];
      final fits = rows.every((row) {
        final name = math.min(_leastName * look.letter, widthOf(row.name, look.nameStyle(row.rank)));
        return look.icon + name + widthOf(row.state, look.stateStyle(row.rank)) + 2 * look.columnGap <= room.width;
      });
      return fits ? _Page._(look: look, rows: rows, more: hasOwnLine ? more : '', moreRank: rest.firstOrNull?.thing.state.rank ?? HouseRank.inOrder) : null;
    }

    final scales = readableScales(theme).toList();
    for (final together in _together) {
      if (tryOut(scales.first, together: together) case final page?) return page;
    }
    for (final scale in scales) {
      if (tryOut(scale, together: _together.last) case final page?) return page;
    }
    // Below the last one it is lower than the settings page makes it, as at Christmas above the landscape.
    for (var scale = scales.last; scale > 0.05; scale *= 0.9) {
      if (tryOut(scale, together: _together.last, canCount: true) case final page?) return page;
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
    Widget text(String text, TextStyle style) => Text(text, style: style, maxLines: 1, softWrap: false, overflow: TextOverflow.ellipsis);
    final lines = [
      for (final (:icon, :name, :state, :rank) in page.rows)
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: look.icon, color: look.stateStyle(rank).color),
            SizedBox(width: look.columnGap),
            Flexible(child: text(name, look.nameStyle(rank))),
            SizedBox(width: look.columnGap),
            text(state, look.stateStyle(rank)),
          ],
        ),
      if (page.more.isNotEmpty) text(page.more, look.stateStyle(page.moreRank)),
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

/// One line and nothing else, as large as the settings want it.
class _AllInOrder extends StatelessWidget {
  static const _mostRows = 3;

  /// The first one that fits is shown.
  final List<String> texts;
  final ThemeData theme;
  final Size room;

  const _AllInOrder(this.texts, {required this.theme, required this.room});

  @override
  Widget build(BuildContext context) {
    final looks = [for (final scale in readableScales(theme)) _Look(theme, scale)];
    final choices = [for (final text in texts) for (final look in looks) (text, look)];
    final (text, look) = choices.firstWhere((choice) {
      final (text, look) = choice;
      final (:size, :isWhole) = measureText(text, look.quiet, room.width - look.icon - look.columnGap, _mostRows);
      return isWhole && size.height <= room.height;
    }, orElse: () => choices.last);
    return Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(Icons.check_circle_outline_rounded, size: look.icon, color: look.quiet.color),
        SizedBox(width: look.columnGap),
        Flexible(child: Text(text, style: look.quiet, maxLines: _mostRows, overflow: TextOverflow.ellipsis)),
      ],
    );
  }
}
