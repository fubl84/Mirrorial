import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/models/ha_tile_colors.dart';
import 'package:mirrorial_display/services/ha_service.dart';
import 'package:mirrorial_display/widgets/modules/ha_tile.dart';

/// The preview in the admin reads the same file (remote_ui/test).
final Map<String, dynamic> shared = jsonDecode(File('test/ha_tiles.json').readAsStringSync());

const standard = {
  'on': HATileColors.standardOn,
  'off': HATileColors.standardOff,
  'temperature': HATileColors.standardTemperature,
  'humidity': HATileColors.standardHumidity,
  'value': HATileColors.standardValue,
};

/// As CSS writes it: #rrggbb, and #rrggbbaa when something shines through.
String css(Color color) {
  final argb = color.toARGB32().toRadixString(16).padLeft(8, '0');
  return '#${argb.substring(2)}${argb.startsWith('ff') ? '' : argb.substring(0, 2)}';
}

Map<String, String> cssOf(HATileColors colors) => {
      'ink': css(colors.ink),
      'accent': css(colors.accent),
      'badge': css(colors.badge),
      'border': css(colors.border),
      'top': css(colors.top),
      'bottom': css(colors.bottom),
    };

void main() {
  for (final example in shared['contents'] as List) {
    test('a tile says what it should: ${example['what']}', () {
      final tile = HAConfiguredEntity.tryParse(example['tile'])!;
      final entity = HAEntity.tryParse({'entity_id': tile.entityId, ...example['state']})!;
      final says = example['says'];
      expect(entity.isAvailable, says != null);
      if (says != null) {
        final content = HATileContent.of(tile, entity, locale: example['locale'] ?? 'en');
        expect((content.name, content.value, content.icon, content.tone.name), (says['name'], says['value'], says['icon'], says['tone']));
        expect(content.colors, standard[says['standard']]);
      }
    });
  }

  test('the colours are the same as in the preview of the admin', () {
    expect({for (final MapEntry(:key, :value) in standard.entries) key: cssOf(value)}, shared['standard']);
    for (final MapEntry(key: color, value: tones) in (shared['own'] as Map).entries) {
      expect({for (final tone in HATileTone.values) tone.name: cssOf(HATileColors.of(parseTileColor(color)!, tone))}, tones, reason: color);
    }
  });

  test('text and icons are readable on a tile of every colour, and on differs from off', () {
    final random = Random(1);
    final colors = [
      for (var red = 0; red < 256; red += 51)
        for (var green = 0; green < 256; green += 51)
          for (var blue = 0; blue < 256; blue += 51) Color.fromARGB(255, red, green, blue),
      for (var count = 0; count < 2000; count += 1) Color(0xFF000000 | random.nextInt(0x1000000)),
    ];
    for (final color in colors) {
      final reason = css(color);
      for (final tone in HATileTone.values) {
        final look = HATileColors.of(color, tone);
        for (final background in [look.top, look.bottom, look.badge]) {
          expect(contrastBetween(look.ink, background), greaterThanOrEqualTo(4.5), reason: '$reason $tone');
          expect(contrastBetween(look.accent, background), greaterThanOrEqualTo(4.5), reason: '$reason $tone');
        }
      }
      expect(contrastBetween(HATileColors.of(color, HATileTone.on).top, HATileColors.of(color, HATileTone.off).top), greaterThanOrEqualTo(3), reason: reason);
    }
  });
}
