import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/services/config_service.dart';

import 'support/display.dart';

/// The wall says which settings it shows. So the page knows when a change is on the wall.
void main() {
  setUpAll(prepareDisplay);

  final morning = DateTime(2026, 3, 18, 7);
  final card = cardOf(['10:00 Mia: Schwimmen'], until: morning.add(const Duration(days: 1)));

  testMirror('new settings are told as soon as they are drawn, and then with every question', (tester) async {
    final backend = FakeBackend(card: card);
    final settings = StreamController<Map<String, dynamic>>();
    await pumpMirror(tester, backend, config: {}, size: const Size(1080, 440), clock: clockFrom(tester, morning), overrides: [
      configStreamProvider.overrideWith((ref) => settings.stream),
    ], asApp: true);
    List<String?> told() => [for (final request in backend.asked) request.url.queryParameters['shown']];
    Future<void> save(String name) async {
      settings.add({...briefOnly(), 'shown': name});
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      await tester.pump(const Duration(seconds: 1));
    }

    await save('3f5a751f');
    expect(told().last, '3f5a751f');
    expect(find.textContaining('Schwimmen'), findsOneWidget);

    final before = told().length;
    settings.add({...briefOnly(), 'shown': '11111111'});
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(told().skip(before), ['11111111'], reason: 'at once, and once');
    expect(find.textContaining('Schwimmen'), findsOneWidget, reason: 'the card stays while it is asked for');

    await tester.pump(const Duration(minutes: 3));
    await tester.pump(const Duration(minutes: 1));
    expect(told().length, greaterThan(before + 1));
    expect(told().skip(before), everyElement('11111111'));
  });

  testMirror('a backend that restarts during a save does not take the card off the wall', (tester) async {
    final backend = FakeBackend(card: card);
    final settings = StreamController<Map<String, dynamic>>();
    await pumpMirror(tester, backend, config: {}, size: const Size(1080, 440), clock: clockFrom(tester, morning), overrides: [
      configStreamProvider.overrideWith((ref) => settings.stream),
    ], asApp: true);
    Future<void> wait(Duration time) async {
      for (var passed = Duration.zero; passed < time; passed += const Duration(milliseconds: 500)) {
        await tester.pump(const Duration(milliseconds: 500));
      }
    }

    settings.add({...briefOnly(), 'shown': '3f5a751f'});
    await wait(const Duration(seconds: 2));
    expect(find.textContaining('Schwimmen'), findsOneWidget);

    backend.card = null;
    settings.add({...briefOnly(), 'shown': '11111111'});
    await wait(const Duration(seconds: 10));
    expect(find.textContaining('Schwimmen'), findsOneWidget);

    backend.card = card;
    final before = backend.asked.length;
    await wait(const Duration(seconds: 10));
    expect(backend.asked.skip(before).map((request) => request.url.queryParameters['shown']), ['11111111'], reason: 'the save is told as soon as somebody listens again');
  });

  testMirror('a mirror without the brief says it too', (tester) async {
    final backend = FakeBackend(card: card);
    final onlyAClock = {
      'gridLayout': {
        'columns': 1, 'rows': 1, 'gap': 0, //
        'modules': [{'type': 'clock', 'x': 0, 'y': 0, 'w': 1, 'h': 1}],
      },
    };
    await pumpMirror(tester, backend, config: {...onlyAClock, 'shown': '3f5a751f'}, size: const Size(1080, 440), clock: clockFrom(tester, morning));
    expect(backend.asked.map((request) => request.url.queryParameters['shown']), contains('3f5a751f'));
  });

  testMirror('settings of the last version have no name, and nothing is told', (tester) async {
    final backend = FakeBackend(card: card);
    await pumpMirror(tester, backend, config: briefOnly(), size: const Size(1080, 440), clock: clockFrom(tester, morning));
    expect(backend.asked.map((request) => request.url.queryParameters), [{'locale': 'de'}]);
  });
}
