import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/eve.dart';

void main() {
  final six = DateTime(2026, 12, 24, 18);
  Eve after(double seconds, {DateTime? ends}) =>
      eveAt(six.add(Duration(milliseconds: (seconds * 1000).round())), (lightsUp: six, ends: ends ?? DateTime(2026, 12, 25)));
  const heights = [0.1, 0.3, 0.5, 0.7, 0.85];
  List<double> lamps(Eve eve) => [for (final height in heights) eve.tree.at(height)];

  test('all day the tree is dark, its star too, and nothing is written', () {
    for (final seconds in [-18 * 3600.0, -3600.0, -0.1]) {
      final eve = after(seconds);
      expect(eve.tree.isDark, isTrue);
      expect([...lamps(eve), eve.tree.at(0), eve.tree.at(1)], everyElement(0));
      expect(eve.written, 0);
    }
  });

  test('the lamps come on from the lowest to the highest, then the star, then the greeting', () {
    double firstTime(bool Function(Eve eve) isSo) {
      for (var seconds = 0.0; seconds < 60; seconds += 0.05) {
        if (isSo(after(seconds))) return seconds;
      }
      fail('it never came');
    }

    final moments = [
      for (final height in heights) firstTime((eve) => eve.tree.at(height) > 0.9),
      firstTime((eve) => eve.tree.at(1) > 0),
      firstTime((eve) => eve.tree.at(1) == 1),
      firstTime((eve) => eve.written > 0),
      firstTime((eve) => eve.written == 1),
    ];
    expect(moments, [...moments]..sort());
    expect(moments.toSet().length, moments.length, reason: 'each has its own moment');
    expect(moments.first, greaterThan(0.5));
    expect(moments.last, lessThan(20));
  });

  test('no light goes out again and none jumps', () {
    var before = after(0);
    for (var seconds = 0.0; seconds < 20; seconds += 1 / 15) {
      final now = after(seconds);
      for (final height in [0.0, ...heights, 1.0]) {
        expect(now.tree.at(height) - before.tree.at(height), inInclusiveRange(0, 0.2), reason: '$height at $seconds s');
      }
      before = now;
    }
  });

  test('all evening it stays as it is, and the greeting fades before the day is over', () {
    for (final seconds in [60.0, 3600.0, 5.9 * 3600]) {
      final eve = after(seconds);
      expect([eve.tree.isLit, eve.written, eve.shown], [true, 1, 1]);
    }
    expect(after(6 * 3600 - 4).shown, inExclusiveRange(0, 1));
    expect(after(6 * 3600 - 0.5).shown, 0);
    expect(after(6 * 3600 - 0.5).tree.isLit, isTrue);
  });

  test('in a short try-out the greeting is written, stays, and fades before it is over', () {
    final ends = six.add(const Duration(seconds: 108));
    expect([for (final seconds in [20.0, 60.0, 99.0]) after(seconds, ends: ends).shown], everyElement(1));
    expect(after(104, ends: ends).shown, inExclusiveRange(0, 1));
    expect(after(107.5, ends: ends).shown, 0);
  });
}
