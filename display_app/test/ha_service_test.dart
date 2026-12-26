import 'dart:convert';
import 'dart:io';
import 'dart:ui';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/services/config_service.dart';
import 'package:mirrorial_display/services/ha_service.dart';

import 'support/home_assistant.dart';

Map<String, dynamic> configWith(Object? cards, {Object? url = 'http://ha.example:8123', Object? token = 'good-token', Object? enabled = true}) => {
      'gridLayout': {
        'modules': [
          {
            'type': 'home_assistant',
            'config': {'enabled': enabled, 'url': url, 'token': token, 'entityCards': cards},
          },
        ],
      },
    };

HASettings settingsFor(List<String> entityIds, {String token = 'good-token'}) => readHASettings(configWith(entityIds, token: token))!;

/// The binding for widget tests lets no test reach a server.
void allowSockets() {
  final before = HttpOverrides.current;
  HttpOverrides.global = null;
  addTearDown(() => HttpOverrides.global = before);
}

void main() {
  group('the settings of a tile', () {
    HAConfiguredEntity tileOf(Object? card) => parseConfiguredHAEntities({'entityCards': [card]}).single;

    test('from before have no name and no colour of their own', () {
      final tile = tileOf({'entityId': 'light.hall', 'icon': 'lightbulb', 'displayType': 'small'});
      expect((tile.entityId, tile.icon, tile.displayType, tile.name, tile.color), ('light.hall', 'lightbulb', HATileDisplayType.small, null, null));
      expect(tileOf('light.hall').displayType, HATileDisplayType.medium);
    });

    test('can name it and colour it', () {
      final tile = tileOf({'entityId': 'light.hall', 'name': ' Hall ', 'color': '#3b82F6'});
      expect((tile.name, tile.color), ('Hall', const Color(0xFF3B82F6)));
    });

    test('never lose a tile because something in them is broken', () {
      for (final broken in [5, '', '  ', null, [], {}, true]) {
        final tile = tileOf({'entityId': 'light.hall', 'name': broken, 'color': broken, 'icon': broken, 'displayType': broken});
        expect((tile.name, tile.color, tile.icon, tile.displayType), (null, null, 'auto', HATileDisplayType.medium), reason: '$broken');
      }
      for (final color in ['blue', '#fff', '#12345', '#1234567', '#gggggg', '3b82f6']) {
        expect(tileOf({'entityId': 'light.hall', 'color': color}).color, null, reason: color);
      }
    });

    test('that name nothing are left out, the order of the others stays', () {
      final tiles = parseConfiguredHAEntities({'entityCards': ['b.b', null, 7, '', {}, {'entityId': 3}, {'id': 'a.a'}]});
      expect(tiles.map((tile) => tile.entityId), ['b.b', 'a.a']);
      expect(parseConfiguredHAEntities({'entityCards': 'broken'}), isEmpty);
      expect(parseConfiguredHAEntities(null), isEmpty);
    });
  });

  test('the address of Home Assistant can have a path, a slash at its end or https', () {
    Uri? socketOf(Object? url) => readHASettings(configWith(['light.hall'], url: url))?.socket;
    expect(socketOf('http://ha.example:8123'), Uri.parse('ws://ha.example:8123/api/websocket'));
    expect(socketOf(' https://ha.example/home/ '), Uri.parse('wss://ha.example/home/api/websocket'));
    for (final broken in ['', 'ha.example:8123', 'http://', '::', 5, null]) {
      expect(socketOf(broken), null, reason: '$broken');
    }
    expect(readHASettings(configWith(['light.hall'], enabled: false)), null);
    expect(readHASettings(configWith(['light.hall'], token: '')), null);
    expect(readHASettings({}), null);
  });

  test('all parts share the login, and the mirror asks for the tiles of each of them', () {
    Map<String, dynamic> part(Map<String, dynamic> settings) => {'type': 'home_assistant', 'config': settings};
    const login = {'url': 'http://ha.example:8123', 'token': 'good-token'};
    final settings = readHASettings({
      'gridLayouts': {
        'portrait': {
          'modules': [
            part({'entities': ['light.hall']}), // as a second part was stored before the login was one for all
            part({...login, 'entities': ['sensor.bedroom', 'light.hall']}),
            {'type': 'module_rotator', 'config': {'modules': [part({...login, 'entities': ['lock.door']})]}},
            {'type': 'house_check', 'config': {...login, 'things': [{'entityId': 'binary_sensor.window', 'name': ''}, {'entityId': 'lock.door', 'name': 'Haustür'}]}},
            {'type': 'departures', 'config': {'things': ['light.elsewhere']}},
          ],
        },
        'landscape': {'modules': [part({...login, 'entities': ['switch.coffee']}), part({...login, 'enabled': false, 'entities': ['light.attic']})]},
      },
    });
    expect(settings?.token, 'good-token');
    expect(settings?.entityIds, {'light.hall', 'sensor.bedroom', 'lock.door', 'binary_sensor.window', 'switch.coffee'});
  });

  test('a house check alone is enough to connect', () {
    final settings = readHASettings({
      'gridLayout': {'modules': [{'type': 'house_check', 'config': {'url': 'http://ha.example:8123', 'token': 'good-token', 'things': [{'entityId': 'lock.door', 'name': ''}]}}]},
    });
    expect([settings?.token, settings?.entityIds], ['good-token', {'lock.door'}]);
  });

  group('the connection', () {
    /// Like the clock of the test, which goes on with every pump.
    late DateTime Function() now;
    late HANotifier notifier;
    HAStates shown() => notifier.state;

    void testConnection(String description, Future<void> Function(WidgetTester tester, FakeHome home) body, {List<String> tiles = const ['light.hall', 'sensor.bedroom']}) {
      testWidgets(description, (tester) async {
        final start = tester.binding.clock.now();
        now = () => DateTime(2026, 3, 19, 7).add(tester.binding.clock.now().difference(start));
        final home = FakeHome({
          'light.hall': {'state': 'on'},
          'sensor.bedroom': {'state': '20.5'},
          'sensor.other': {'state': '1'},
        });
        notifier = HANotifier(open: home.open, now: now)..use(settingsFor(tiles));
        await tester.pump();
        await body(tester, home);
        notifier.dispose();
      });
    }

    testConnection('shows the states of the chosen things, and each change', (tester, home) async {
      expect(shown().link, HALink.live);
      expect(shown().stale, null);
      expect(shown().entities.keys, unorderedEquals(['light.hall', 'sensor.bedroom']));

      home
        ..change('light.hall', 'off')
        ..change('sensor.other', '2');
      await tester.pump();
      expect(shown().entities['light.hall']!.state, 'off');
      expect(shown().entities.length, 2);

      home.change('light.hall', null);
      await tester.pump();
      expect(shown().entities.keys, ['sensor.bedroom'], reason: 'it was deleted in Home Assistant');
    });

    testConnection('comes back by itself, and meanwhile the old values are marked as old', (tester, home) async {
      await tester.pump(const Duration(minutes: 3));
      expect(home.tries.length, 1, reason: 'a good connection stays');
      home
        ..isReachable = false
        ..drop();
      await tester.pump();
      final lostAt = now();
      expect(shown().entities['light.hall']!.state, 'on');
      expect(lostAt.difference(shown().stale!.dataFrom!), lessThanOrEqualTo(HANotifier.heartbeat));

      home
        ..isReachable = true
        ..states['light.hall'] = {'state': 'off'};
      await tester.pump(const Duration(seconds: 2));
      await tester.pump();
      expect(shown().link, HALink.live);
      expect(shown().stale, null);
      expect(shown().entities['light.hall']!.state, 'off');
    });

    testConnection('waits longer after each try that fails, up to a minute', (tester, home) async {
      home
        ..isReachable = false
        ..drop();
      await tester.pump();
      final waits = <int>[];
      var last = now();
      while (waits.length < 8) {
        final tries = home.tries.length;
        await tester.pump(const Duration(seconds: 1));
        if (home.tries.length > tries) {
          waits.add(now().difference(last).inSeconds);
          last = now();
        }
      }
      expect(waits, [2, 4, 8, 16, 32, 60, 60, 60]);
      expect(shown().stale!.dataFrom, DateTime(2026, 3, 19, 7), reason: 'the time of the values and not of the last try');

      home.isReachable = true;
      await tester.pump(const Duration(seconds: 60));
      await tester.pump();
      home.drop();
      await tester.pump(const Duration(seconds: 2));
      await tester.pump();
      expect(shown().link, HALink.live, reason: 'after a good connection it starts with short waits again');
    });

    testConnection('notices a network that is gone without a goodbye', (tester, home) async {
      home.isSilent = true;
      await tester.pump(HANotifier.heartbeat * 2);
      expect(shown().stale, isNotNull);
      home.isSilent = false;
      await tester.pump(const Duration(minutes: 1));
      await tester.pump();
      expect(shown().stale, null);
      expect(shown().link, HALink.live);
    });

    testConnection('gives up a try that nobody answers', (tester, home) async {
      home
        ..isSilent = true
        ..drop();
      await tester.pump(const Duration(seconds: 3));
      final tries = home.tries.length;
      await tester.pump(HANotifier.heartbeat + const Duration(seconds: 5));
      expect(home.tries.length, tries + 1);
    });

    testConnection('does not try again with a token that is refused, only with a new one', (tester, home) async {
      home
        ..token = 'new-token'
        ..drop();
      await tester.pump(const Duration(seconds: 2));
      await tester.pump();
      expect(shown().link, HALink.refused);
      expect(shown().entities, isEmpty);
      final tries = home.tries.length;
      await tester.pump(const Duration(hours: 1));
      notifier.use(settingsFor(['light.hall']));
      await tester.pump(const Duration(hours: 1));
      expect(home.tries.length, tries);

      notifier.use(settingsFor(['light.hall'], token: 'new-token'));
      await tester.pump();
      expect(shown().link, HALink.live);
    });

    testConnection('stays when the family changes its tiles, and a new tile gets its value at once', (tester, home) async {
      notifier.use(settingsFor(['sensor.other', 'light.hall']));
      expect(shown().entities['light.hall']!.state, 'on', reason: 'nothing flickers');
      await tester.pump();
      expect(shown().entities.keys, unorderedEquals(['light.hall', 'sensor.other']));
      expect(home.tries.length, 1);
    });

    testConnection('ends when Home Assistant is switched off', (tester, home) async {
      notifier.use(null);
      expect(shown().entities, isEmpty);
      await tester.pump(const Duration(hours: 1));
      expect(home.tries.length, 1);
    });

    testConnection('survives nonsense', (tester, home) async {
      for (final text in ['', '{', '[]', 'null', '{"type":5}', '{"type":"event"}', '{"type":"event","event":{"data":{"entity_id":"light.hall","new_state":7}}}', '{"type":"result","result":[null,{},{"entity_id":5}]}']) {
        home.sayRaw(text);
      }
      await tester.pump();
      home.change('light.hall', 'on');
      await tester.pump();
      expect(shown().entities['light.hall']!.state, 'on');
    });
  });

  test('a real socket: a server that goes away and comes back', () async {
    allowSockets();
    final clients = <WebSocket>[];
    Future<HttpServer> serve(int port) async {
      final server = await HttpServer.bind(InternetAddress.loopbackIPv4, port);
      server.listen((request) async {
        final socket = await WebSocketTransformer.upgrade(request);
        clients.add(socket);
        socket.add(jsonEncode({'type': 'auth_required'}));
        socket.listen((text) {
          final message = jsonDecode(text);
          if (message['type'] == 'auth') {
            socket.add(jsonEncode({'type': 'auth_ok'}));
          } else if (message['type'] == 'get_states') {
            socket.add(jsonEncode({
              'id': message['id'],
              'type': 'result',
              'result': [
                {'entity_id': 'light.hall', 'state': 'on ${clients.length}', 'attributes': {}},
              ],
            }));
          }
        });
      });
      return server;
    }

    final server = await serve(0);
    final port = server.port;
    final container = ProviderContainer(overrides: [
      configStreamProvider.overrideWith((ref) => Stream.value(configWith(['light.hall'], url: 'http://127.0.0.1:$port'))),
    ]);
    Future<void> until(bool Function(HAStates) isSo) async {
      for (var tries = 0; !isSo(container.read(haProvider)); tries += 1) {
        expect(tries, lessThan(200), reason: 'it takes too long');
        await Future<void>.delayed(const Duration(milliseconds: 50));
      }
    }

    container.listen(haProvider, (_, __) {});
    await until((home) => home.entities['light.hall']?.state == 'on 1');
    await server.close(force: true);
    await clients.last.close();
    await until((home) => home.stale != null);
    await Future<void>.delayed(const Duration(milliseconds: 2500)); // one try that is refused
    final again = await serve(port);
    await until((home) => home.entities['light.hall']?.state == 'on 2' && home.stale == null);
    container.dispose();
    await again.close(force: true);
  });

  test('a real socket: a try that nobody answers does not stay open', () async {
    allowSockets();
    final server = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
    final ends = <Future<void>>[];
    server.listen((socket) => ends.add(socket.drain<void>()));
    final channel = openHASocket(Uri.parse('ws://127.0.0.1:${server.port}/api/websocket'), patience: const Duration(milliseconds: 200));
    channel.ready.ignore();
    await expectLater(channel.stream, emitsInOrder([emitsError(anything), emitsDone]));
    await Future.wait(ends).timeout(const Duration(seconds: 5));
    expect(ends.length, 1);
    await server.close();
  });
}
