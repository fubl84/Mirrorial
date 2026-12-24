import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mirrorial_display/services/config_service.dart';
import 'package:mirrorial_display/widgets/modules/clock_module.dart';
import 'package:mirrorial_display/widgets/modules/travel_time_module.dart';

import 'support/display.dart';

/// The questions of a part that takes turns. Each page is built anew when its turn comes, and once each of them asked the
/// backend again: about 500 times in an hour.
class CountingBackend extends FakeBackend {
  final counts = <String, int>{};
  final bodies = <String>[];
  int? minutes = 12;
  String code = '';

  @override
  http.Client get client => MockClient((request) async {
        final path = request.url.path;
        counts[path] = (counts[path] ?? 0) + 1;
        if (path == '/api/display/calendar/events') {
          return http.Response('{"events": []}', 200);
        }
        if (path != '/api/display/travel-time') {
          return http.Response('', 404);
        }
        bodies.add(request.body);
        return http.Response(
          jsonEncode({
            'updatedAt': '2026-03-18T06:02:00.000Z',
            'items': [
              for (final way in jsonDecode(request.body)['items'] as List)
                {'id': way['id'], 'label': 'Schulstraße 4', 'mode': 'car', 'status': minutes == null ? 'missing_location' : (code.isEmpty ? 'live' : 'estimated'), 'code': code, 'durationMinutes': minutes},
            ],
          }),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      });

  int get ways => counts['/api/display/travel-time'] ?? 0;
}

Map<String, dynamic> way(String name, {String address = 'Schulstraße 4'}) => {'id': 'way_1', 'label': name, 'enabled': true, 'destinationAddress': address, 'mode': 'car'};

Map<String, dynamic> turning(List<Map<String, dynamic>> ways, {int refreshMinutes = 30, String second = 'calendar'}) => {
      'system': {'displayLocale': 'de'},
      'services': {'travel': {'refreshMinutes': refreshMinutes}},
      'gridLayout': {
        'columns': 1, 'rows': 1, 'gap': 0, //
        'modules': [
          {
            'type': 'module_rotator', 'x': 0, 'y': 0, 'w': 1, 'h': 1, //
            'config': {
              'rotationSeconds': 10,
              'modules': [
                {'id': 'a', 'type': 'travel_time', 'config': {'items': ways}},
                {'id': 'b', 'type': second},
              ],
            },
          },
        ],
      },
    };

void main() {
  setUpAll(prepareDisplay);

  final morning = DateTime(2026, 3, 18, 7);
  const size = Size(1080, 400);

  Future<void> pass(WidgetTester tester, Duration time) async {
    for (var passed = Duration.zero; passed < time; passed += const Duration(seconds: 1)) {
      await tester.pump(const Duration(seconds: 1));
    }
  }

  testMirror('the ways are asked when they are shown and due, and not at every turn', (tester) async {
    final backend = CountingBackend();
    await pumpMirror(tester, backend, config: turning([way('Schule')]), size: size, clock: clockFrom(tester, morning));
    expect(find.text('12m'), findsOneWidget);
    await pass(tester, const Duration(minutes: 29));
    expect(backend.ways, 1);
    expect(backend.counts['/api/display/calendar/events'], lessThanOrEqualTo(6), reason: 'the calendar every 5 minutes');
    await pass(tester, const Duration(minutes: 2));
    expect(backend.ways, 2);
    await pass(tester, const Duration(hours: 2));
    expect(backend.ways, lessThanOrEqualTo(6));
  });

  testMirror('a page that comes round again shows its ways at once', (tester) async {
    await pumpMirror(tester, CountingBackend(), config: turning([way('Schule')]), size: size, clock: clockFrom(tester, morning));
    await pass(tester, const Duration(seconds: 12));
    expect(find.text('12m'), findsNothing);
    while (find.byType(TravelTimeModule).evaluate().isEmpty) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    await tester.pump(const Duration(milliseconds: 16)); // the page begins to fade in
    expect(find.text('Schule'), findsOneWidget);
    expect(find.text('12m'), findsOneWidget);
  });

  testMirror('without a page there is nothing, and above all no second clock', (tester) async {
    final config = turning([]);
    config['gridLayout']['modules'][0]['config']['modules'] = <Map<String, dynamic>>[];
    await pumpMirror(tester, CountingBackend(), config: config, size: size, clock: clockFrom(tester, morning));
    expect(find.byType(ClockModule), findsNothing);
    expect(tester.takeException(), null);
  });

  testMirror('a part of any kind can take turns, and none becomes a clock', (tester) async {
    await pumpMirror(tester, CountingBackend(), config: turning([way('Schule')], second: 'greeting'), size: size, clock: clockFrom(tester, morning));
    await pass(tester, const Duration(seconds: 12));
    expect(find.byType(ClockModule), findsNothing);
    expect(find.text('Unknown Module: greeting'), findsOneWidget, reason: 'module_registry.dart decides what there is');
  });

  testMirror('a name that is being typed asks nothing, another address does', (tester) async {
    final backend = CountingBackend();
    final settings = StreamController<Map<String, dynamic>>();
    await pumpMirror(tester, backend, config: {}, size: size, clock: clockFrom(tester, morning), overrides: [configStreamProvider.overrideWith((ref) => settings.stream)]);
    Future<void> type(Map<String, dynamic> item) async {
      settings.add(turning([item]));
      await tester.pump();
      await tester.pump();
    }

    for (final name in ['Sch', 'Schu', 'Schule']) {
      await type(way(name));
      expect(find.text(name), findsOneWidget);
      expect(find.text('12m'), findsOneWidget);
    }
    expect(backend.ways, 1);
    expect(backend.bodies.single, isNot(contains('label')));

    await type(way(''));
    expect(find.text('Schulstraße 4'), findsOneWidget, reason: 'without a name it is the one of the place');
    await type(way('Schule', address: 'Hafenweg 1'));
    expect(backend.ways, 2);
  });

  testMirror('a way that waits for an address gets its time within two minutes', (tester) async {
    final backend = CountingBackend()..minutes = null;
    await pumpMirror(tester, backend, config: turning([way('Schule')]), size: size, clock: clockFrom(tester, morning));
    expect(find.text('Route prüfen'), findsOneWidget);
    await pass(tester, const Duration(minutes: 5));
    backend.minutes = 12;
    await pass(tester, const Duration(minutes: 2));
    final before = backend.ways;
    expect(before, lessThanOrEqualTo(8));
    await pass(tester, const Duration(minutes: 20));
    expect(backend.ways, before);
  });

  testMirror('without a network the time is an estimate and says so, until the network is back', (tester) async {
    final backend = CountingBackend()..code = 'network';
    await pumpMirror(tester, backend, config: turning([way('Schule')]), size: size, clock: clockFrom(tester, morning));
    expect(find.text('Geschätzt'), findsOneWidget);
    expect(find.text('Pünktlich'), findsNothing);
    backend.code = '';
    await pass(tester, const Duration(minutes: 2));
    while (find.byType(TravelTimeModule).evaluate().isEmpty) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('Pünktlich'), findsOneWidget);
    final before = backend.ways;
    await pass(tester, const Duration(minutes: 20));
    expect(backend.ways, before);
  });

  testMirror('without ways the part says so and asks nothing', (tester) async {
    final backend = CountingBackend();
    await pumpMirror(tester, backend, config: turning([way('Schule')..['enabled'] = false]), size: size, clock: clockFrom(tester, morning));
    expect(find.text('Noch keine Wege'), findsOneWidget);
    expect(backend.ways, 0);
  });
}
