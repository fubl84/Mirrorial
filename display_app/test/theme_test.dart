import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/main.dart';

import 'support/display.dart';

/// Settings can come from a backup file that somebody has edited. What the display cannot read there must not make it grey.
void main() {
  late TextTheme usual;
  setUpAll(() async {
    await prepareDisplay();
    usual = buildDisplayTheme({}).textTheme;
  });

  test('a colour that is none, and a font that nobody has, get their usual value', () {
    for (final color in ['red', '', '#12', '#GGGGGG', 7, null, <String>[]]) {
      final theme = buildDisplayTheme({'primaryColor': color, 'secondaryColor': color, 'accentColor': color}).textTheme;
      expect((theme.bodyLarge!.color, theme.bodyMedium!.color, theme.titleLarge!.color), (usual.bodyLarge!.color, usual.bodyMedium!.color, usual.titleLarge!.color), reason: '$color');
    }
    for (final font in ['Comic Sans', '', 7, null]) {
      expect(buildDisplayTheme({'fontFamily': font}).textTheme.bodyLarge!.fontFamily, usual.bodyLarge!.fontFamily, reason: '$font');
    }
  });

  test('the text stays at a size that can be read', () {
    double sizeOf(Object? size) => buildDisplayTheme({'fontSizeBase': size}).textTheme.bodyLarge!.fontSize!;
    expect([null, 'big', 0, -3, 900, 20, 18.5].map(sizeOf), [16, 16, 8, 8, 64, 20, 18.5]);
  });

  test('what the settings page stores counts', () {
    final theme = buildDisplayTheme({'primaryColor': '#aBcDeF', 'fontFamily': 'Inter'}).textTheme;
    expect(theme.bodyLarge!.color, const Color(0xFFABCDEF));
    expect(theme.bodyLarge!.fontFamily, contains('Inter'));
  });
}
