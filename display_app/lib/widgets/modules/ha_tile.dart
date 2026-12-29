import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../models/ha_tile_colors.dart';
import '../../services/ha_service.dart';

const haTileIcons = {
  'lightbulb': Icons.lightbulb_rounded,
  'power': Icons.power_settings_new_rounded,
  'plug': Icons.power_rounded,
  'thermometer': Icons.thermostat_rounded,
  'droplets': Icons.water_drop_rounded,
  'fan': Icons.air_rounded,
  'wind': Icons.air_rounded,
  'activity': Icons.sensors_rounded,
  'lock': Icons.lock_rounded,
  'home': Icons.home_rounded,
  'toggle': Icons.toggle_on_rounded,
};

const _onOffDomains = {'light', 'switch', 'binary_sensor', 'input_boolean', 'fan', 'lock', 'cover'};
const _onStates = {'on', 'active', 'home', 'open', 'unlocked'};

/// What Home Assistant calls a state, in the words of the mirror. STATES in tiles.js has the same.
const _stateWords = {
  'en': {
    'not_home': 'away', 'home': 'at home', 'heat': 'heat', 'cool': 'cool', 'heat_cool': 'heat/cool', 'auto': 'automatic', 'dry': 'dry', 'fan_only': 'fan',
  },
  'de': {
    'on': 'an', 'off': 'aus', 'open': 'offen', 'closed': 'zu', 'opening': 'geht auf', 'closing': 'geht zu',
    'locked': 'abgeschlossen', 'unlocked': 'aufgeschlossen', 'locking': 'wird abgeschlossen', 'unlocking': 'wird aufgeschlossen', 'jammed': 'klemmt',
    'not_home': 'unterwegs', 'home': 'zu Hause', 'heat': 'heizen', 'cool': 'kühlen', 'heat_cool': 'heizen/kühlen', 'auto': 'automatisch', 'dry': 'trocknen', 'fan_only': 'lüften',
  },
};
const _openings = {'door', 'garage_door', 'window', 'opening'};

/// The word for [state]. A contact at a door only says on and off, and means open and closed.
String _wordFor(String state, {required String domain, required String deviceClass, required String locale}) {
  final meant = domain != 'binary_sensor'
      ? state
      : switch ((state, deviceClass)) {
          ('on', 'lock') => 'unlocked',
          ('off', 'lock') => 'locked',
          ('on', _) when _openings.contains(deviceClass) => 'open',
          ('off', _) when _openings.contains(deviceClass) => 'closed',
          _ => state,
        };
  return _stateWords[locale == 'de' ? 'de' : 'en']![meant] ?? meant.replaceAll('_', ' ');
}

final _decimal = RegExp(r'^-?\d+\.\d+$');
String _capital(String text) => text.replaceRange(0, 1, text[0].toUpperCase());
String _numberIn(String locale, String text) => locale == 'de' && _decimal.hasMatch(text) ? text.replaceFirst('.', ',') : text;

/// What a tile says about [entity]. remote_ui/src/modules/homeassistant/tiles.js says the same in the admin, and
/// test/ha_tiles.json holds both to it.
class HATileContent {
  final String name;
  final String value;
  final String icon;
  final HATileTone tone;
  final HATileColors colors;

  const HATileContent({required this.name, required this.value, required this.icon, required this.tone, required this.colors});

  factory HATileContent.of(HAConfiguredEntity tile, HAEntity entity, {String locale = 'en'}) {
    final domain = entity.entityId.split('.').first;
    final unit = '${entity.attributes['unit_of_measurement'] ?? ''}';
    final deviceClass = '${entity.attributes['device_class'] ?? ''}'.toLowerCase();
    final isTemperature = domain == 'climate' || deviceClass == 'temperature' || unit.contains('°');
    final isHumidity = deviceClass == 'humidity' || unit == '%';

    final (tone, standard) = switch (domain) {
      _ when _onOffDomains.contains(domain) => _onStates.contains(entity.state.toLowerCase())
          ? (HATileTone.on, HATileColors.standardOn)
          : (HATileTone.off, HATileColors.standardOff),
      _ when isTemperature => (HATileTone.value, HATileColors.standardTemperature),
      _ when isHumidity => (HATileTone.value, HATileColors.standardHumidity),
      _ => (HATileTone.value, HATileColors.standardValue),
    };
    final icon = switch (domain) {
      'light' => 'lightbulb',
      'switch' || 'input_boolean' => 'power',
      'fan' => 'fan',
      'lock' => 'lock',
      _ when tone != HATileTone.value => 'toggle',
      _ when isTemperature => 'thermometer',
      _ when isHumidity => 'droplets',
      _ => 'activity',
    };
    String word() => _wordFor(entity.state.toLowerCase(), domain: domain, deviceClass: deviceClass, locale: locale);
    final value = switch (domain) {
      _ when tone != HATileTone.value => word().toUpperCase(),
      // The state of a thermostat is its mode. How warm it is stands beside it, without a unit.
      'climate' => switch (entity.attributes['current_temperature']) {
          final num warm => '${_numberIn(locale, '${warm == warm.roundToDouble() ? warm.round() : warm}')}°',
          _ => _capital(word()),
        },
      // Somebody who is neither at home nor away is in a place that the family has named.
      'person' || 'device_tracker' => const {'home', 'not_home'}.contains(entity.state) ? _capital(word()) : entity.state,
      _ => '${_numberIn(locale, entity.state)}$unit',
    };
    final color = tile.color;
    return HATileContent(
      name: tile.name ?? entity.friendlyName,
      value: value,
      icon: haTileIcons.containsKey(tile.icon) ? tile.icon : icon,
      tone: tone,
      colors: color == null ? standard : HATileColors.of(color, tone),
    );
  }
}

const _quiet = HATileColors(
  ink: Color(0xC7FFFFFF),
  accent: Color(0x99FFFFFF),
  badge: Color(0x0FFFFFFF),
  border: Color(0x1AFFFFFF),
  top: Color(0x0AFFFFFF),
  bottom: Color(0x0AFFFFFF),
);

/// One thing of Home Assistant. Everything on it grows with [cell], the side of a small tile, so the preview in the admin
/// is a smaller picture of the same tile.
class HATileView extends StatelessWidget {
  final HAConfiguredEntity tile;
  final HAEntity? entity;
  final HATileDisplayType size;
  final double cell;

  /// Why there is no value. It is only shown when there is none.
  final String missing;
  final String locale;

  const HATileView({super.key, required this.tile, required this.entity, required this.size, required this.cell, required this.missing, this.locale = 'en'});

  @override
  Widget build(BuildContext context) {
    final entity = this.entity;
    final content = entity == null || !entity.isAvailable ? null : HATileContent.of(tile, entity, locale: locale);
    final colors = content?.colors ?? _quiet;
    final look = _Look(Theme.of(context).textTheme, colors, cell / 68);
    final name = content?.name ?? tile.name ?? entity?.friendlyName ?? tile.entityId;
    final icon = content == null ? Icons.link_off_rounded : haTileIcons[content.icon]!;

    return Container(
      padding: EdgeInsets.all(look.px(switch (size) { HATileDisplayType.small => 6, HATileDisplayType.medium => 8, HATileDisplayType.large => 14 })),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(look.px(size == HATileDisplayType.large ? 22 : 16)),
        border: Border.all(color: colors.border),
        gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [colors.top, colors.bottom]),
      ),
      child: switch (size) {
        HATileDisplayType.small => _small(look, name, icon, content),
        HATileDisplayType.medium => _medium(look, name, icon, content),
        HATileDisplayType.large => _large(look, name, icon, content),
      },
    );
  }

  Widget _small(_Look look, String name, IconData icon, HATileContent? content) {
    final tone = content?.tone;
    return Stack(
      fit: StackFit.expand,
      children: [
        Column(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Icon(icon, size: look.px(tone == HATileTone.value ? 18 : 22), color: look.colors.accent),
            if (tone == HATileTone.value) look.value(content!.value, size: 14, room: 54),
            look.name(name, size: 10, room: 54, rows: tone == HATileTone.value ? 1 : 2, align: TextAlign.center),
          ],
        ),
        if (tone == HATileTone.on || tone == HATileTone.off) Align(alignment: Alignment.topRight, child: look.dot(isFilled: tone == HATileTone.on)),
      ],
    );
  }

  Widget _medium(_Look look, String name, IconData icon, HATileContent? content) {
    return Row(
      children: [
        look.badge(icon, size: 34),
        SizedBox(width: look.px(8)),
        Expanded(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              look.name(name, size: 12, room: 88, rows: content == null ? 1 : 2),
              if (content == null)
                look.reason(missing, size: 9.5)
              else if (content.tone == HATileTone.value)
                look.value(content.value, size: 17, room: 88)
              else
                look.state(content.value, size: 12, room: 88),
            ],
          ),
        ),
      ],
    );
  }

  Widget _large(_Look look, String name, IconData icon, HATileContent? content) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        look.badge(icon, size: 40),
        const Spacer(),
        if (content != null)
          content.tone == HATileTone.value ? look.value(content.value, size: 32, room: 118) : look.state(content.value, size: 20, room: 118),
        look.name(name, size: 15, room: 118, rows: 2),
        if (content == null) look.reason(missing, size: 11),
      ],
    );
  }
}

/// The parts of a tile. All sizes are those of a tile with a side of 68, [scale] makes them larger.
class _Look {
  final TextTheme texts;
  final HATileColors colors;
  final double scale;

  const _Look(this.texts, this.colors, this.scale);

  double px(double size) => size * scale;

  Text _text(String text, TextStyle style, double size, {Color? color, int rows = 1, TextAlign? align}) => Text(
        text,
        maxLines: rows,
        overflow: TextOverflow.ellipsis,
        textAlign: align,
        textScaler: TextScaler.noScaling,
        style: _styleOf(style, size, color ?? colors.ink),
      );

  TextStyle _styleOf(TextStyle style, double size, Color color) =>
      style.copyWith(fontSize: px(size), height: 1.15, letterSpacing: 0, color: color);

  /// The text at a size at which its longest word has room in the tile, so that no word breaks in the middle.
  /// In a single row the whole text counts as one word.
  Widget _fitted(String text, TextStyle style, {required double size, required double atLeast, required double room, Color? color, int rows = 1, TextAlign? align}) {
    final words = rows == 1 ? [text] : text.split(RegExp(r'(?<=-)|\s+'));
    final guess = fittingSize(words.map((word) => word.length).reduce(math.max), size: size, room: room, atLeast: atLeast);
    return LayoutBuilder(builder: (context, constraints) {
      final drawn = _styleOf(style, guess, color ?? colors.ink);
      final widest = words.map((word) => _widthOf(word, DefaultTextStyle.of(context).style.merge(drawn))).reduce(math.max);
      final fits = widest <= constraints.maxWidth ? guess : math.max(atLeast, guess * constraints.maxWidth / (widest + 1));
      return _text(text, style, fits, color: color, rows: rows, align: align);
    });
  }

  static double _widthOf(String word, TextStyle style) {
    final painter = TextPainter(text: TextSpan(text: word, style: style), textDirection: TextDirection.ltr, maxLines: 1)..layout();
    final width = painter.width;
    painter.dispose();
    return width;
  }

  Widget name(String text, {required double size, required double room, required int rows, TextAlign? align}) =>
      _fitted(text, texts.titleMedium!, size: size, atLeast: size * 0.7, room: room, rows: rows, align: align);

  Widget value(String text, {required double size, required double room}) =>
      _fitted(text, texts.titleLarge!, size: size, atLeast: size * 0.4, room: room);

  Widget state(String text, {required double size, required double room}) =>
      _fitted(text, texts.titleLarge!, size: size, atLeast: size * 0.6, room: room, color: colors.accent);

  Text reason(String text, {required double size}) => _text(text, texts.bodyLarge!, size, color: colors.accent, rows: 2);

  Widget badge(IconData icon, {required double size}) => Container(
        width: px(size),
        height: px(size),
        decoration: BoxDecoration(shape: BoxShape.circle, color: colors.badge),
        child: Icon(icon, size: px(size / 2), color: colors.accent),
      );

  /// Filled for on and a ring for off, so that it also tells them apart for somebody who does not see the colours.
  Widget dot({required bool isFilled}) => Container(
        width: px(8),
        height: px(8),
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: isFilled ? colors.accent : null,
          border: Border.all(color: colors.accent, width: px(1.5)),
        ),
      );
}
