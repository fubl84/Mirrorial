import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:mirrorial_display/main.dart';

void main() {
  test('the first start needs no internet for the font: every weight of the theme comes with the app', () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    GoogleFonts.config.allowRuntimeFetching = false;
    final theme = buildDisplayTheme({}).textTheme;
    await GoogleFonts.pendingFonts(); // fails for a file that would have to be downloaded

    double widthOf(TextStyle? style) => (TextPainter(
          text: TextSpan(text: 'Kinderarzt', style: TextStyle(fontFamily: style!.fontFamily, fontWeight: style.fontWeight, fontSize: 100)),
          textDirection: TextDirection.ltr,
        )..layout())
            .width;
    final [regular, medium, bold] = [theme.bodyLarge, theme.titleMedium, theme.displayLarge].map(widthOf).toList();
    expect(regular, lessThan(600), reason: 'a letter of the font that the tests fall back to is 100 wide');
    expect(medium, greaterThan(regular));
    expect(bold, greaterThan(medium));
  });
}
