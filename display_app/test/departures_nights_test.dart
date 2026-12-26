import 'package:flutter_test/flutter_test.dart';

import 'support/departures.dart';
import 'support/display.dart';
import 'support/layouts.dart';

/// The two nights in which the clocks are changed. Run this with TZ=Europe/Berlin, too: where the clocks are never changed there is
/// nothing to see.
void main() {
  setUpAll(prepareDisplay);

  final spring = changeOf2026(const Duration(hours: 1)), autumn = changeOf2026(const Duration(hours: -1));
  String two(int number) => '$number'.padLeft(2, '0');
  String name(DateTime time) => '${two(time.toLocal().hour)}:${two(time.toLocal().minute)}';

  /// What leaves [minutes] after [start], as it stands on the mirror.
  Future<List<String>> waitsAt(WidgetTester tester, DateTime start, List<int> minutes) async {
    final board = boardOf(start, [for (final each in minutes) leaves(start.add(Duration(minutes: each)), 'N6', 'Universität', late: 0)]);
    await pumpMirror(tester, BoardBackend((_) => board), config: mirrorWith([departuresPart(12, 8)]), size: portrait, clock: clockFrom(tester, start));
    return departureRows(tester).map((row) => row.split(' | ').last).toList();
  }

  testMirror('in spring the minutes go over the missing hour, and the times are those of the clock by then', (tester) async {
    final start = spring!.subtract(const Duration(minutes: 10));
    expect(await waitsAt(tester, start, [5, 25, 70, 190]), ['in 5 Min.', 'in 25 Min.', name(spring.add(const Duration(hours: 1))), name(spring.add(const Duration(hours: 3)))]);
    expect(name(spring.add(const Duration(hours: 1))), '${two(start.hour + 3)}:00', reason: 'an hour and ten minutes later the clock shows two more');
    await tester.pump(const Duration(minutes: 12));
    await tester.pump();
    expect(departureRows(tester).first, 'N6 | Universität | in 13 Min.');
  }, skip: spring == null);

  testMirror('in autumn a time that comes twice is told in minutes when it is the second one', (tester) async {
    final second = autumn!, start = second.subtract(const Duration(minutes: 90));
    expect(name(second.add(const Duration(minutes: 20))), name(second.subtract(const Duration(minutes: 40))));
    expect(
      await waitsAt(tester, start, [50, 65, 110, 155]), //
      ['in 50 Min.', name(second.subtract(const Duration(minutes: 25))), 'in 110 Min.', name(second.add(const Duration(minutes: 65)))],
    );
    await tester.pump(const Duration(minutes: 60));
    await tester.pump();
    expect(departureRows(tester).map((row) => row.split(' | ').last), ['in 5 Min.', 'in 50 Min.', name(second.add(const Duration(minutes: 65)))]);
    await tester.pump(const Duration(minutes: 40));
    await tester.pump();
    expect(departureRows(tester).first, 'N6 | Universität | in 10 Min.', reason: 'the clock has gone back, and the time has not');
  }, skip: autumn == null);
}
