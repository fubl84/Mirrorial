import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/services/ha_service.dart';

import 'support/display.dart';
import 'support/home_assistant.dart';
import 'support/house.dart';
import 'support/layouts.dart';

void main() {
  setUpAll(prepareDisplay);

  /// [changes] are the states that are different from the quiet house. Null is a thing that is gone.
  FakeHome homeWith(Map<String, String?> changes) {
    final states = quietHouse();
    for (final MapEntry(key: id, value: state) in changes.entries) {
      state == null ? states.remove(id) : states[id]!['state'] = state;
    }
    return FakeHome(states);
  }

  final everything = quietHouse().keys.toList();
  final windows = everything.where((id) => id.startsWith('binary_sensor.window')).toList();
  final lamps = everything.where((id) => id.startsWith('light.')).toList();

  // ---- the table ----

  testHouse('each kind of thing says in words what is not in order, and nothing when it is', (tester) async {
    final kinds = (jsonDecode(File('test/house_kinds.json').readAsStringSync())['kinds'] as List).cast<List>();
    final home = FakeHome({
      for (final [domain, deviceClass, _, states as Map] in kinds)
        for (final state in states.keys) '$domain.${deviceClass}_$state': thingOf(state, name: 'Ding', deviceClass: deviceClass),
    });
    for (final [domain, deviceClass, _, states as Map] in kinds) {
      for (final MapEntry(key: state, value: says) in states.entries) {
        await hangHouse(tester, home, things: ['$domain.${deviceClass}_$state']);
        final lines = readHouse(tester);
        says == '' ? expect(lines.single, isNot(contains('|')), reason: '$domain $deviceClass $state') : expect(lines, ['Ding | $says'], reason: '$domain $deviceClass $state');
      }
    }
  });

  // ---- everything in order ----

  testHouse('all in order names what was looked at, and nothing else', (tester) async {
    for (final (things, german, english) in [
      (everything, 'Fenster, Tür und Garage zu, abgeschlossen, Lichter und Herd aus', 'Windows, door and garage closed, locked, lights and Herd off'),
      (windows, 'Fenster zu', 'Windows closed'),
      (['binary_sensor.terrace'], 'Tür zu', 'Door closed'),
      ([...windows, 'binary_sensor.terrace'], 'Fenster und Tür zu', 'Windows and door closed'),
      (['lock.front'], 'Abgeschlossen', 'Locked'),
      (lamps, 'Lichter aus', 'Lights off'),
      (lamps.take(1), 'Licht aus', 'Light off'),
      (['switch.stove'], 'Herd aus', 'Herd off'),
      ([...windows, 'switch.stove'], 'Fenster zu, Herd aus', 'Windows closed, Herd off'),
      ([...lamps, 'lock.front'], 'Abgeschlossen, Lichter aus', 'Locked, lights off'),
      (['binary_sensor.water', 'binary_sensor.smoke'], 'Kein Rauch, kein Wasser', 'No smoke, no water'),
      ([...windows, 'binary_sensor.water'], 'Fenster zu', 'Windows closed'),
    ]) {
      for (final (locale, text) in [('de', german), ('en', english)]) {
        await hangHouse(tester, FakeHome(quietHouse()), things: things, locale: locale);
        expect(readHouse(tester), [text]);
      }
    }
  });

  testHouse('several devices are counted, because nobody has looked at all of them', (tester) async {
    final home = FakeHome({'switch.a': thingOf('off', name: 'Herd'), 'input_boolean.b': thingOf('off', name: 'Bügeleisen'), 'light.c': thingOf('off', name: 'Flur')});
    await hangHouse(tester, home);
    expect(readHouse(tester), ['Licht und 2 Geräte aus']);
  });

  // ---- what is open ----

  testHouse('the most important first, each with its own symbol, name and state', (tester) async {
    await hangHouse(tester, homeWith({'light.lamp_1': 'on', 'switch.stove': 'on', 'binary_sensor.window_kitchen': 'on', 'lock.front': 'unlocked', 'binary_sensor.water': 'on', 'cover.garage': 'opening', 'binary_sensor.terrace': 'on'}), h: 10);
    expect(readHouse(tester), [
      'Waschküche | meldet Wasser', 'Haustür | nicht abgeschlossen', 'Terrassentür | offen', 'Garage | geht auf', 'Fenster Küche | offen', 'Herd | an', 'Licht Küche | an', //
    ]);
    final icons = tester.widgetList<Icon>(find.descendant(of: houseTile, matching: find.byType(Icon))).map((icon) => icon.icon).toList();
    expect(icons.toSet(), hasLength(7));
    expect(houseText(tester, 'meldet Wasser').style!.color, isNot(houseText(tester, 'offen').style!.color));
    expect(houseText(tester, 'Waschküche').style!.fontWeight, FontWeight.w700);
  });

  testHouse('an own name goes before the one from Home Assistant, also for the device in the calm line', (tester) async {
    final things = [{'entityId': 'binary_sensor.window_bath', 'name': 'Bad oben'}, {'entityId': 'switch.stove', 'name': 'Backofen'}];
    await hangHouse(tester, homeWith({'binary_sensor.window_bath': 'on'}), things: things);
    expect(readHouse(tester), ['Bad oben | offen']);
    await hangHouse(tester, FakeHome(quietHouse()), things: things);
    expect(readHouse(tester), ['Fenster zu, Backofen aus']);
  });

  testHouse('it hears of each change at once', (tester) async {
    final home = FakeHome(quietHouse());
    await hangHouse(tester, home, things: windows);
    Future<List<String>> after(String id, String? state) async {
      home.change(id, state);
      await tester.pump();
      await tester.pump();
      return readHouse(tester);
    }

    expect(await after('binary_sensor.window_bath', 'on'), ['Fenster Bad | offen']);
    expect(await after('light.lamp_0', 'on'), ['Fenster Bad | offen'], reason: 'nobody has asked for the lamps');
    expect(await after('binary_sensor.window_bath', 'off'), ['Fenster zu']);
    expect(home.tries, hasLength(1));
    expect(home.heard.map((message) => message['type']).toSet(), {'auth', 'subscribe_events', 'get_states'}, reason: 'it never switches anything');
  });

  // ---- honesty ----

  testHouse('what does not answer is never in order', (tester) async {
    for (final (changes, says) in <(Map<String, String?>, List<String>)>[
      ({'binary_sensor.window_bath': 'unavailable'}, ['Fenster Bad | antwortet nicht']),
      ({'binary_sensor.window_bath': 'unknown', 'binary_sensor.window_mia': 'unavailable'}, ['2 Sensoren | antworten nicht']),
      ({'binary_sensor.window_bath': null}, ['1 Sensor | antwortet nicht']),
      ({'light.lamp_0': 'unavailable', 'binary_sensor.window_bath': 'unavailable'}, ['2 Geräte | antworten nicht']),
      ({'light.lamp_0': null}, ['1 Gerät | antwortet nicht']),
      ({'binary_sensor.window_bath': 'unavailable', 'binary_sensor.window_mia': 'on', 'light.lamp_1': 'on'}, ['Fenster Mia | offen', 'Fenster Bad | antwortet nicht', 'Licht Küche | an']),
      ({for (final id in everything) id: 'unavailable'}, ['14 Geräte | antworten nicht']),
    ]) {
      await hangHouse(tester, homeWith(changes), things: everything);
      expect(readHouse(tester), says);
    }
    await hangHouse(tester, homeWith({'binary_sensor.window_bath': 'unknown', 'binary_sensor.window_mia': null}), things: windows, locale: 'en');
    expect(readHouse(tester), ['2 sensors | do not answer']);
  });

  testHouse('a thing that is deleted in Home Assistant is missed, with the name that somebody gave it', (tester) async {
    final home = FakeHome(quietHouse());
    await hangHouse(tester, home, things: [...windows.skip(1), {'entityId': windows.first, 'name': 'Bad oben'}]);
    expect(readHouse(tester), ['Fenster zu']);
    home.change(windows.first, null);
    await tester.pump();
    await tester.pump();
    expect(readHouse(tester), ['Bad oben | antwortet nicht']);
  });

  testHouse('while the connection is lost nothing is in order, and old values are not shown', (tester) async {
    final home = homeWith({'binary_sensor.window_bath': 'on'});
    await hangHouse(tester, home, things: [...windows, ...lamps]);
    expect(readHouse(tester), ['Fenster Bad | offen']);

    home
      ..isReachable = false
      ..drop();
    await tester.pump();
    await tester.pump();
    expect(readHouse(tester), ['Keine Verbindung zu Home Assistant'], reason: 'somebody can have opened more of them since then');
    await tester.pump(const Duration(minutes: 20));
    expect(readHouse(tester), ['Keine Verbindung zu Home Assistant']);

    home
      ..isReachable = true
      ..states['binary_sensor.window_bath']!['state'] = 'off'
      ..states['light.lamp_0']!['state'] = 'on';
    await tester.pump(const Duration(minutes: 1));
    await tester.pump();
    await tester.pump();
    expect(readHouse(tester), ['Licht Flur | an']);
  });

  testHouse('a network that is gone without a goodbye ends the calm line within a minute', (tester) async {
    final home = FakeHome(quietHouse());
    await hangHouse(tester, home, things: windows);
    expect(readHouse(tester), ['Fenster zu']);
    home.isSilent = true;
    await tester.pump(HANotifier.heartbeat);
    await tester.pump(HANotifier.heartbeat);
    await tester.pump();
    expect(readHouse(tester), ['Keine Verbindung zu Home Assistant']);
  });

  testHouse('nothing chosen, no Home Assistant, a key that is refused and no answer yet have a sentence each', (tester) async {
    for (final (locale, nothing, missing, refused, waiting) in [
      ('de', 'Noch nichts zum Prüfen gewählt', 'Home Assistant ist noch nicht verbunden', 'Home Assistant lehnt den Zugang ab', 'Warte auf Home Assistant'),
      ('en', 'Nothing chosen to check yet', 'Home Assistant is not connected yet', 'Home Assistant refuses the token', 'Waiting for Home Assistant'),
    ]) {
      await hangHouse(tester, FakeHome(quietHouse()), things: [], locale: locale);
      expect(readHouse(tester), [nothing]);
      await hangHouse(tester, FakeHome(quietHouse()), parts: [housePart(12, 6, windows, login: const {})], locale: locale);
      expect(readHouse(tester), [missing]);
      await hangHouse(tester, FakeHome(quietHouse())..token = 'another-token', locale: locale);
      expect(readHouse(tester), [refused]);
      await hangHouse(tester, FakeHome(quietHouse())..isReachable = false, locale: locale);
      expect(readHouse(tester), [waiting]);
    }
  });

  testHouse('settings that nobody can read do not take the tile off the wall', (tester) async {
    const login = {'url': 'http://ha.example:8123', 'token': 'good-token'};
    for (final (things, says) in <(Object?, List<String>)>[
      (null, ['Noch nichts zum Prüfen gewählt']), ('lock.front', ['Noch nichts zum Prüfen gewählt']), ([null, 7, '', {}, {'name': 'Bad'}], ['Noch nichts zum Prüfen gewählt']), //
      ([{'entityId': 'lock.front', 'name': 7}], ['Abgeschlossen']), (['lock.front'], ['Abgeschlossen']), ([{'entityId': 'sensor.odd', 'name': ''}], ['1 Gerät | antwortet nicht']),
    ]) {
      await hangHouse(tester, FakeHome(quietHouse()), parts: [{...housePart(12, 6, []), 'config': {...login, 'things': things}}]);
      expect([readHouse(tester), tester.takeException()], [says, null], reason: '$things');
    }
  });

  // ---- one connection ----

  testHouse('two house checks and the Smart Home Tiles share one connection', (tester) async {
    final home = homeWith({'light.lamp_0': 'on', 'binary_sensor.window_mia': 'on'});
    await hangHouse(tester, home, parts: [
      housePart(12, 6, windows),
      {'type': 'home_assistant', 'x': 0, 'y': 6, 'w': 12, 'h': 8, 'config': {'entityCards': [{'entityId': 'switch.stove'}], 'url': 'http://ha.example:8123', 'token': 'good-token'}},
      housePart(12, 6, lamps, y: 20),
    ]);
    expect(houseTile, findsNWidgets(2));
    expect([find.text('Fenster Mia'), find.text('Licht Flur'), find.text('OFF')], everyElement(findsOneWidget));
    expect(home.tries, hasLength(1));
  });

  // ---- room ----

  /// Everything lies in its place, no text lies on another one, nothing but a name is cut, and none is too small for two metres.
  void expectReadable(WidgetTester tester, String reason, {double smallest = 16.9}) {
    expect(tester.takeException(), null, reason: reason);
    final box = tester.getRect(houseTile).inflate(0.5);
    final places = <Rect>[];
    for (final element in find.descendant(of: houseTile, matching: find.byType(Text)).evaluate()) {
      final text = element.widget as Text, place = tester.getRect(find.byWidget(text));
      expect(box.contains(place.topLeft) && box.contains(place.bottomRight), isTrue, reason: '$reason: ${text.data} at $place outside of $box');
      expect(text.style!.fontSize, greaterThanOrEqualTo(smallest), reason: '$reason: ${text.data}');
      for (final other in places) {
        expect(place.deflate(0.5).overlaps(other), isFalse, reason: '$reason: ${text.data} at $place lies on a text at $other');
      }
      places.add(place);
    }
  }

  testHouse('many lamps are one line before a door is lost', (tester) async {
    final changes = {'lock.front': 'unlocked', 'binary_sensor.terrace': 'on', for (final lamp in lamps) lamp: 'on'};
    await hangHouse(tester, homeWith(changes), h: 12);
    expect(readHouse(tester), hasLength(7), reason: 'there is room for each lamp');
    await hangHouse(tester, homeWith(changes), h: 6);
    expect(readHouse(tester), ['Haustür | nicht abgeschlossen', 'Terrassentür | offen', '5 Lichter | an']);
    expect(houseText(tester, '5 Lichter').style!.fontSize, 22, reason: 'the letters stay as large as they are');
    await hangHouse(tester, homeWith(changes), h: 6, locale: 'en');
    expect(readHouse(tester).last, '5 lights | on');
  });

  testHouse('then the letters get smaller, and what still has no room is counted', (tester) async {
    final home = FakeHome({
      'lock.front': thingOf('unlocked', name: 'Haustür'),
      for (var number = 1; number <= 9; number += 1) 'binary_sensor.window_$number': windowOf('Fenster $number', 'on'),
      for (var number = 1; number <= 4; number += 1) 'light.lamp_$number': thingOf('on', name: 'Licht $number'),
    });
    await hangHouse(tester, home, h: 9);
    expect(readHouse(tester), hasLength(11));
    expect(houseText(tester, 'Haustür').style!.fontSize, inExclusiveRange(16.9, 22));
    await hangHouse(tester, home, h: 4);
    expect(readHouse(tester), ['Haustür | nicht abgeschlossen', 'Fenster 1 | offen', 'Fenster 2 | offen', '+11 weitere']);
    expectReadable(tester, 'as many as there are');
    expect(houseText(tester, '+11 weitere').style!.color, houseText(tester, 'offen').style!.color, reason: 'open windows are among them');
  });

  final long = {
    'lock.long': thingOf('unlocked', name: 'Eingangstür vom Mehrfamilienhaus an der Lindenallee'),
    'binary_sensor.long': windowOf('Dachflächenfensterkontaktsensor', 'on'),
    'binary_sensor.wide': windowOf('W' * 40, 'on'),
    'cover.long': thingOf('closing', name: 'Garagentor hinten links', deviceClass: 'garage'),
    'binary_sensor.co': thingOf('on', name: 'Heizungskeller im Anbau', deviceClass: 'carbon_monoxide'),
    'switch.long': thingOf('on', name: 'Steckdose für das Bügeleisen im Hauswirtschaftsraum'),
    'light.gone': thingOf('unavailable', name: 'Lichterkette'),
    'light.gone_too': thingOf('unknown', name: 'Stehlampe'),
    for (var number = 0; number < 12; number += 1) 'light.lamp_$number': thingOf('on', name: 'Deckenlampe $number'),
  };

  for (final size in [portrait, landscape]) {
    final isUpright = size == portrait;
    // From the smallest one on that the settings page makes.
    final places = isUpright ? [(8, 4), (8, 6), (8, 24), (12, 4), (12, 6), (24, 4), (24, 12), (24, 48)] : [(6, 3), (6, 6), (6, 20), (10, 3), (10, 5), (15, 4), (30, 3), (30, 20)];
    testHouse('in every place the states are whole and nothing is lost without a word, ${isUpright ? 'upright' : 'sideways'}', (tester) async {
      for (final (w, h) in places) {
        for (final fontSize in [8, 16, 18, 32, 64]) {
          for (final locale in ['de', 'en']) {
            for (final (gap, align) in [(8, 'stretch'), (24, 'center')]) {
              final reason = '$w x $h, letters of $fontSize, $locale, gap $gap, $align';
              await hangHouse(tester, FakeHome(long), w: w, h: h, size: size, fontSize: fontSize, locale: locale, gap: gap, align: align);
              expectReadable(tester, reason);
              final lines = readHouse(tester), rows = lines.where((line) => line.contains(' | ')).toList();
              expect(rows.first, endsWith(locale == 'de' ? 'meldet Kohlenmonoxid' : 'reports carbon monoxide'), reason: reason);
              expect(rows.length, greaterThanOrEqualTo(2), reason: '$reason: $lines');
              for (final row in rows) {
                expect(isWhole(tester, houseText(tester, row.split(' | ').last)), isTrue, reason: '$reason: $row');
              }
              int countOf(String line) => int.parse(RegExp(r'^\+?(\d+)').firstMatch(line)?[1] ?? '1');
              expect(lines.map(countOf).reduce((a, b) => a + b), long.length, reason: '$reason: $lines');

              await hangHouse(tester, FakeHome(quietHouse()), w: w, h: h, size: size, fontSize: fontSize, locale: locale, gap: gap, align: align);
              expectReadable(tester, '$reason, in order');
              expect(isWhole(tester, houseText(tester, readHouse(tester).single)), isTrue, reason: '$reason: ${readHouse(tester)}');

              await hangHouse(tester, FakeHome()..isReachable = false, things: ['lock.front'], w: w, h: h, size: size, fontSize: fontSize, locale: locale, gap: gap, align: align);
              expectReadable(tester, '$reason, a sentence');
            }
          }
        }
      }
    });
  }

  for (final h in [4, 5, 6]) {
    testHouse('at Christmas a place of $h rows gets lower, and the first line stays', (tester) async {
      Future<void> hang(FakeHome home) => hangHouse(tester, home, parts: [housePart(8, h, everything, y: 48 - h)], start: DateTime(2026, 12, 24, 14, 24), festive: {'christmas': {'enabled': true}});
      await hang(homeWith({'lock.front': 'unlocked', 'binary_sensor.terrace': 'on', 'binary_sensor.window_bath': 'on'}));
      expect(tester.takeException(), null);
      expect(readHouse(tester).first, startsWith('Haustür | nicht abgeschlossen'));
      await hang(homeWith({}));
      expect(tester.takeException(), null);
    });
  }

  // ---- standing still ----

  testHouse('it is drawn again only when one of its lines changes', (tester) async {
    final states = {...quietHouse(), 'light.lamp_0': thingOf('on', name: 'Licht Flur')};
    Future<int> pictures(List<Map<String, dynamic>> parts, {Future<void> Function(FakeHome home)? meanwhile}) async {
      final home = FakeHome({for (final MapEntry(:key, :value) in states.entries) key: {...value}});
      await hangHouse(tester, home, parts: parts);
      await countPictures(tester, const Duration(seconds: 3));
      final before = await countPictures(tester, const Duration(minutes: 10), refresh: const Duration(seconds: 1));
      if (meanwhile == null) return before;
      await meanwhile(home);
      return countPictures(tester, const Duration(minutes: 10), refresh: const Duration(seconds: 1));
    }

    Future<int> alone(Future<void> Function(FakeHome home)? meanwhile) async => await pictures([housePart(12, 8, everything)], meanwhile: meanwhile) - await pictures([]);
    expect(await alone(null), 0, reason: 'nothing changes');
    expect(await alone((home) async {
      for (var bright = 10; bright < 250; bright += 10) {
        home.states['light.lamp_0']!['attributes'] = {'friendly_name': 'Licht Flur', 'brightness': bright};
        home.change('light.lamp_0', 'on');
        home.change('light.elsewhere', bright.isEven ? 'on' : 'off');
        await tester.pump(Duration.zero);
      }
    }), 0, reason: 'a lamp gets brighter, and it is on as before');
    expect(await alone((home) async => home.change('lock.front', 'unlocked')), inInclusiveRange(1, 2));
  });

  testHouse('it takes turns with other parts, and is right at once when it comes round again', (tester) async {
    final home = FakeHome(quietHouse());
    await hangHouse(tester, home, parts: [
      {
        'type': 'module_rotator', 'x': 0, 'y': 0, 'w': 12, 'h': 8, //
        'config': {
          'rotationSeconds': 5,
          'modules': [
            housePart(12, 8, windows),
            {'type': 'clock'},
          ],
        },
      },
    ]);
    expect(readHouse(tester), ['Fenster zu']);
    await countPictures(tester, const Duration(seconds: 7));
    expect(houseTile, findsNothing);
    home.change('binary_sensor.window_mia', 'on');
    await countPictures(tester, const Duration(seconds: 5));
    expect(readHouse(tester), ['Fenster Mia | offen']);
    expect(home.tries, hasLength(1));
  });
}
