import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/display.dart';

/// An update waits until the display has said that it has drawn, and at the start of the mirror the backend can be the slower one.
void main() {
  setUpAll(prepareDisplay);

  Future<void> show(WidgetTester tester, FakeBackend backend) =>
      pumpMirror(tester, backend, config: {}, size: const Size(1080, 1920), clock: clockFrom(tester, DateTime(2026, 12, 29, 12)));
  const drawn = {'width': 1080, 'height': 1920, 'devicePixelRatio': 1.0};

  testMirror('the display says once that it has drawn', (tester) async {
    final backend = FakeBackend();
    await show(tester, backend);
    await tester.pump(const Duration(minutes: 5));
    expect(backend.statuses, [drawn]);
  });

  testMirror('it says so again until the backend has heard it, and then no more', (tester) async {
    final backend = FakeBackend()..statusesToLose = 3;
    await show(tester, backend);
    expect(backend.statuses, hasLength(1));
    for (var second = 0; second < 15; second += 1) {
      await tester.pump(const Duration(seconds: 1));
    }
    expect(backend.statuses, [drawn, drawn, drawn, drawn]);
    await tester.pump(const Duration(minutes: 5));
    expect(backend.statuses, hasLength(4));
  });

  testMirror('when the picture gets another size meanwhile, only the new one counts', (tester) async {
    final backend = FakeBackend()..statusesToLose = 1;
    await show(tester, backend);
    tester.view.physicalSize = const Size(1920, 1080);
    await tester.pump();
    await tester.pump(const Duration(minutes: 1));
    expect(backend.statuses, [drawn, {...drawn, 'width': 1920, 'height': 1080}]);
  });
}
