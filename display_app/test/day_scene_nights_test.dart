import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/services/day_scene.dart';

import 'support/display.dart';

/// The times of day in the two nights in which the clocks are changed. Run this with TZ=Europe/Berlin, too: where the clocks are
/// never changed there is nothing to see.
void main() {
  final spring = changeOf2026(const Duration(hours: 1)), autumn = changeOf2026(const Duration(hours: -1));

  /// What begins from the evening before until noon, with the time on the wall.
  List<String> begins(DateTime change, {String morning = '05:00'}) {
    final times = dayTimesOf({'scenes': {'enabled': true, 'starts': {'morning': morning, 'day': '11:00', 'night': '21:30'}}})!;
    final all = <String>[];
    DayScene? last;
    for (var now = DateTime(change.year, change.month, change.day - 1, 21); now.day != change.day || now.hour < 12; now = now.add(const Duration(minutes: 1))) {
      final scene = times.at(now, isClockSure: true, isCelebrated: false);
      if (scene != last) all.add('${scene.name} ${'${now.hour}'.padLeft(2, '0')}:${'${now.minute}'.padLeft(2, '0')}');
      last = scene;
    }
    return all;
  }

  for (final (name, change) in [('spring', spring), ('autumn', autumn)]) {
    test('in $name each time begins once, by the clock on the wall', () {
      expect(begins(change!), ['day 21:00', 'night 21:30', 'morning 05:00', 'day 11:00']);
    }, skip: change == null);
  }

  test('a morning that begins in the hour that is missing begins right after it', () {
    final before = '${'${spring!.subtract(const Duration(hours: 1)).hour + 1}'.padLeft(2, '0')}:30';
    expect(begins(spring, morning: before), ['day 21:00', 'night 21:30', 'morning ${'${spring.hour}'.padLeft(2, '0')}:00', 'day 11:00']);
  }, skip: spring == null);
}
