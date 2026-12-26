import 'package:flutter_test/flutter_test.dart';

import 'support/display.dart';
import 'support/hours.dart';
import 'support/layouts.dart';

/// The two nights in which the clocks are changed. Run this with TZ=Europe/Berlin, too: where the clocks are never changed there is
/// nothing to see.
void main() {
  setUpAll(prepareDisplay);

  /// The moment in 2026 at which the clock is put forward by an hour, or back. Null where nobody does that.
  DateTime? changeOf2026(Duration by) {
    for (var hour = DateTime(2026); hour.year == 2026; hour = hour.add(const Duration(hours: 1))) {
      if (hour.timeZoneOffset - hour.subtract(const Duration(hours: 1)).timeZoneOffset == by) return hour;
    }
    return null;
  }

  final spring = changeOf2026(const Duration(hours: 1)), autumn = changeOf2026(const Duration(hours: -1));
  String name(int hour) => '${'${hour % 24}'.padLeft(2, '0')}:00';

  /// Each hour is one degree warmer than the one before.
  Future<void> hang(WidgetTester tester, DateTime now, {List<Map<String, dynamic>> events = const []}) => pumpMirror(
        tester,
        HoursBackend(weather: weatherFrom(now, [for (var hour = 0; hour < 24; hour += 1) ('cloudy', hour, 0)]), events: events),
        config: hoursOnly(24, 8),
        size: portrait,
        clock: clockFrom(tester, now),
      );
  // An hour that is there twice has only one name, so the entries of this night are given in UTC.
  Map<String, dynamic> entry(DateTime start, Duration length) => timed('Nachtzug', start.toUtc(), start.add(length).toUtc());
  List<double> leftsOf(WidgetTester tester, String text) => [for (final element in inHours(text).evaluate()) tester.getRect(find.byWidget(element.widget)).left];

  testMirror('in spring one hour is missing, and an entry over it is as short as it is', (tester) async {
    final before = spring!.subtract(const Duration(hours: 1)), missing = before.hour + 1;
    await hang(tester, before.subtract(const Duration(minutes: 35)), events: [entry(before, const Duration(hours: 2))]);
    expect(columnsOf(tester).take(4), [name(before.hour - 1), name(before.hour), name(missing + 1), name(missing + 2)]);
    expect(columnsOf(tester), hasLength(12));
    expect(inHours(name(missing)), findsNothing);
    final bar = tester.getRect(barOf('#38bdf8'));
    expect(bar.left, moreOrLessEquals(leftsOf(tester, name(before.hour)).single, epsilon: 0.5));
    expect(leftsOf(tester, name(missing + 2)).single - bar.right, inInclusiveRange(1, 8), reason: 'two hours later the clock shows three more');
    expect(leftsOf(tester, '2°').single, leftsOf(tester, name(missing + 1)).single, reason: 'and its weather is that of the hour after');
  }, skip: spring == null);

  testMirror('in autumn one hour is there twice, each with its own weather', (tester) async {
    final second = autumn!, twice = name(second.hour);
    await hang(tester, second.subtract(const Duration(minutes: 90)), events: [entry(second.subtract(const Duration(minutes: 30)), const Duration(hours: 1))]);
    expect(columnsOf(tester).take(4), [name(second.hour - 1), twice, twice, name(second.hour + 1)]);
    expect(columnsOf(tester), hasLength(12));
    final [left, right] = leftsOf(tester, twice);
    expect([leftsOf(tester, '1°').single, leftsOf(tester, '2°').single], [left, right]);
    final bar = tester.getRect(barOf('#38bdf8'));
    expect(bar.left, moreOrLessEquals((left + right) / 2, epsilon: 0.5), reason: 'from half past to half past is an hour');
    expect(bar.width, inInclusiveRange(right - left - 8, right - left - 1));
  }, skip: autumn == null);

  testMirror('in autumn it moves on at the end of the first of the two', (tester) async {
    final second = autumn!, twice = name(second.hour);
    await hang(tester, second.subtract(const Duration(seconds: 30)));
    expect(columnsOf(tester).take(3), [twice, twice, name(second.hour + 1)]);
    await tester.pump(const Duration(seconds: 31));
    await tester.pump();
    expect(columnsOf(tester).take(2), [twice, name(second.hour + 1)]);
    await tester.pump(const Duration(hours: 1));
    await tester.pump();
    expect(columnsOf(tester).first, name(second.hour + 1));
  }, skip: autumn == null);

  testMirror('the new day begins at midnight in both nights', (tester) async {
    for (final change in [spring!, autumn!]) {
      final evening = DateTime(change.year, change.month, change.day - 1, 21, 10);
      await hang(tester, evening);
      expect(columnsOf(tester).take(5), ['21:00', '22:00', '23:00', 'So.', '01:00']);
      expect(tester.getRect(midnightLine).left, inInclusiveRange(leftsOf(tester, 'So.').single - 10, leftsOf(tester, 'So.').single - 1));
    }
  }, skip: spring == null || autumn == null);
}
