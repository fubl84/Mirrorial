import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/services/slow_clock.dart';

void main() {
  testWidgets('ticks at the pace that was asked for, and stands still when nobody listens', (tester) async {
    final clock = SlowClock();
    final fast = <double>[];
    final slow = <double>[];
    void addFast() => fast.add(clock.pace(15).value);
    void addSlow() => slow.add(clock.pace(5).value);
    expect(clock.isRunning, isFalse);

    clock.pace(15).addListener(addFast);
    clock.pace(5).addListener(addSlow);
    await tester.pump(const Duration(seconds: 2));
    expect(fast, hasLength(30));
    expect(slow, hasLength(10));
    expect(fast, containsAll(slow), reason: 'what moves slowly is drawn together with what moves fast');
    expect(slow.last, 2);

    clock.pace(15).removeListener(addFast);
    await tester.pump(const Duration(seconds: 1));
    expect(fast, hasLength(30));
    expect(slow.last, 3);

    clock.pace(5).removeListener(addSlow);
    expect(clock.isRunning, isFalse, reason: 'a timer that is left over also makes this test fail');
    await tester.pump(const Duration(minutes: 1));
    expect(clock.pace(5).value, 3);
  });

  testWidgets('a listener that goes away while the clock ticks does not stop the others', (tester) async {
    final clock = SlowClock();
    final slow = <double>[];
    void addSlow() => slow.add(clock.pace(5).value);
    void once() => clock.pace(30).removeListener(once);
    clock.pace(30).addListener(once);
    clock.pace(5).addListener(addSlow);
    await tester.pump(const Duration(seconds: 2));
    expect(slow, hasLength(10));
    clock.pace(5).removeListener(addSlow);
  });

  testWidgets('the last listener that goes away while the clock ticks stops it', (tester) async {
    final clock = SlowClock();
    var ticks = 0;
    void once() {
      ticks += 1;
      clock.pace(15).removeListener(once);
    }

    clock.pace(15).addListener(once);
    await tester.pump(const Duration(seconds: 1));
    expect((ticks, clock.isRunning), (1, false));
  });
}
