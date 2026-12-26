import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/models/house_check.dart';
import 'package:mirrorial_display/services/backend_client.dart';
import 'package:mirrorial_display/services/ha_service.dart';

/// What the house check makes of the states of Home Assistant, without a mirror around it.
void main() {
  final table = jsonDecode(File('test/house_kinds.json').readAsStringSync()) as Map<String, dynamic>;

  HAStates homeWith(Map<String, (String state, String deviceClass)> things, {HALink link = HALink.live, Set<String>? asked, StaleInfo? stale}) => HAStates(
        link: link,
        asked: asked ?? things.keys.toSet(),
        stale: stale,
        entities: {
          for (final MapEntry(key: id, value: (state, deviceClass)) in things.entries)
            id: HAEntity(entityId: id, state: state, friendlyName: 'Name of $id', attributes: {if (deviceClass.isNotEmpty) 'device_class': deviceClass}),
        },
      );
  HouseCheck checkOf(HAStates home, [Iterable<String>? ids]) => HouseCheck.of([for (final id in ids ?? home.asked) HAConfiguredEntity(entityId: id)], home);
  List<(String, HouseState, int)> linesOf(HouseCheck check, {Set<HouseKind> together = const {}}) => [for (final line in check.lines(together: together)) (line.thing.name.split('.').last, line.thing.state, line.count)];

  test('the table of the mirror has the kinds that the page offers, and no others', () {
    for (final [domain as String, deviceClass as String, kind, states as Map] in (table['kinds'] as List).cast<List>()) {
      final rule = houseRuleOf('$domain.x', deviceClass.isEmpty ? null : deviceClass);
      expect([rule?.kind.name, rule?.states.keys.toSet()], [kind, states.keys.toSet()], reason: '$domain $deviceClass');
    }
    final named = {for (final [domain, deviceClass, ...] in (table['kinds'] as List).cast<List>()) ...['$domain.$deviceClass', if (deviceClass == '' && domain != 'binary_sensor') domain]};
    expect(houseRules.keys.toSet().difference(named), isEmpty, reason: 'every row of the table is in the file');
    for (final [domain, deviceClass] in (table['others'] as List).cast<List>()) {
      expect(houseRuleOf('$domain.x', deviceClass), null, reason: '$domain $deviceClass');
    }
  });

  test('in order is only what says so', () {
    for (final [domain as String, deviceClass as String, _, states as Map] in (table['kinds'] as List).cast<List>()) {
      for (final state in ['unavailable', 'unknown', '', 'none', 'ON', 'off ', 'Closed', '0', 'undefined']) {
        final check = checkOf(homeWith({'$domain.x': (state, deviceClass)}));
        expect([check.isInOrder, check.things.single.state], [false, HouseState.silent], reason: '$domain $deviceClass "$state"');
      }
      // The words of another kind say nothing here.
      final others = {'on', 'off', 'open', 'closed', 'locked', 'unlocked'}.difference(states.keys.toSet());
      for (final state in others) {
        expect(checkOf(homeWith({'$domain.x': (state, deviceClass)})).things.single.state, HouseState.silent, reason: '$domain $deviceClass "$state"');
      }
    }
  });

  test('a thing that Home Assistant has changed into something else does not count as in order', () {
    final check = checkOf(homeWith({'binary_sensor.x': ('off', 'motion'), 'sensor.y': ('off', ''), 'light.z': ('off', '')}));
    expect([check.isInOrder, linesOf(check)], [false, [('', HouseState.silent, 2)]]);
  });

  test('without an answer that is new nobody knows how the house is, whatever was known before', () {
    const closed = {'binary_sensor.x': ('off', 'window')};
    final chosen = closed.keys.toList();
    String? whyNot(HAStates home, [List<String>? ids]) {
      final check = checkOf(home, ids ?? chosen);
      expect([check.isInOrder, check.things], [false, isEmpty]);
      return check.whyNot;
    }

    expect(whyNot(homeWith(closed, link: HALink.waiting, stale: StaleInfo(DateTime(2026)))), 'house_no_connection');
    expect(whyNot(homeWith(closed, stale: const StaleInfo(null))), 'house_no_connection');
    expect(whyNot(const HAStates()), 'ha_waiting');
    expect(whyNot(const HAStates(link: HALink.missing)), 'ha_missing');
    expect(whyNot(const HAStates(link: HALink.refused)), 'ha_refused');
    expect(whyNot(homeWith(closed), []), 'house_nothing_chosen');
    expect(whyNot(homeWith(closed, asked: {})), 'ha_waiting', reason: 'it is new in the settings, and the answer is on its way');
    expect(whyNot(homeWith(closed), [...chosen, 'light.new']), 'ha_waiting');
    expect(checkOf(homeWith(closed)).isInOrder, isTrue);
  });

  test('the most important comes first, then the doors, and all of one kind in the order of the settings', () {
    final check = checkOf(homeWith({
      'light.b': ('on', ''), 'light.a': ('on', ''), 'switch.stove': ('on', ''), 'binary_sensor.gone': ('unavailable', 'window'), 'binary_sensor.w2': ('on', 'window'), //
      'binary_sensor.w1': ('on', 'window'), 'cover.blind': ('opening', 'blind'), 'binary_sensor.door': ('on', 'door'), 'lock.jammed': ('jammed', ''), 'lock.open': ('open', ''),
      'binary_sensor.water': ('on', 'moisture'), 'binary_sensor.smoke': ('on', 'smoke'), 'binary_sensor.fine': ('off', 'window'),
    }));
    expect(linesOf(check).map((line) => line.$1), ['smoke', 'water', 'jammed', 'open', 'door', 'w2', 'w1', 'blind', 'gone', 'stove', 'b', 'a']);
  });

  test('only the kinds that are named are drawn together, and what does not answer always is', () {
    final check = checkOf(homeWith({
      'light.a': ('on', ''), 'light.b': ('on', ''), 'light.c': ('off', ''), 'switch.d': ('on', ''), 'input_boolean.e': ('on', ''), //
      'binary_sensor.f': ('on', 'window'), 'binary_sensor.g': ('on', 'window'), 'binary_sensor.h': ('unknown', 'window'), 'lock.i': ('unavailable', ''),
    }));
    expect(linesOf(check), hasLength(7));
    expect(linesOf(check, together: {HouseKind.light}).skip(3), [('d', HouseState.on, 1), ('e', HouseState.on, 1), ('', HouseState.on, 2)]);
    expect(linesOf(check, together: {HouseKind.light, HouseKind.device}).skip(2), [('', HouseState.silent, 2), ('', HouseState.on, 2), ('', HouseState.on, 2)]);
    expect(check.lines().firstWhere((line) => line.count == 2).thing.isSensor, isFalse, reason: 'one of them is a lock');
  });

  test('two answers that say the same are the same', () {
    HAStates home(String state, {Map<String, Object> more = const {}}) => HAStates(link: HALink.live, asked: const {'light.a'}, entities: {
          'light.a': HAEntity(entityId: 'light.a', state: state, friendlyName: 'Flur', attributes: {'friendly_name': 'Flur', ...more}),
        });
    expect(checkOf(home('on', more: {'brightness': 20})), checkOf(home('on', more: {'brightness': 90})));
    expect(checkOf(home('on')).hashCode, checkOf(home('on')).hashCode);
    expect(checkOf(home('on')), isNot(checkOf(home('off'))));
  });
}
