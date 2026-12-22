import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/services/display_preferences.dart';

void main() {
  test('display preferences default to English and 24h', () {
    expect(resolveDisplayLocale(null), 'en');
    expect(resolveUse24HourFormat(null, null), true);
  });
}
