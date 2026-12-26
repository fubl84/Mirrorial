import 'package:flutter/foundation.dart';

import '../services/ha_service.dart';

/// What a thing is, for somebody who leaves the house. What is of the same importance is shown in this order.
enum HouseKind { smoke, carbonMonoxide, gas, water, lock, door, garage, gate, window, opening, awning, blind, curtain, cover, device, light }

/// The most important one first.
enum HouseRank { urgent, unlocked, open, silent, on, inOrder }

/// How a thing is. Its words are 'house_<name>' in display_preferences.dart.
enum HouseState {
  smoke(HouseRank.urgent),
  carbonMonoxide(HouseRank.urgent),
  gas(HouseRank.urgent),
  water(HouseRank.urgent),
  unlocked(HouseRank.unlocked),
  unlocking(HouseRank.unlocked),
  locking(HouseRank.unlocked),
  jammed(HouseRank.unlocked),
  unlatched(HouseRank.unlocked),
  open(HouseRank.open),
  opening(HouseRank.open),
  closing(HouseRank.open),
  silent(HouseRank.silent),
  on(HouseRank.on),
  inOrder(HouseRank.inOrder);

  final HouseRank rank;

  const HouseState(this.rank);
}

typedef HouseRule = ({HouseKind kind, Map<String, HouseState> states});

const _contact = {'on': HouseState.open, 'off': HouseState.inOrder};
const _onOff = {'on': HouseState.on, 'off': HouseState.inOrder};
const _cover = {'open': HouseState.open, 'opening': HouseState.opening, 'closing': HouseState.closing, 'closed': HouseState.inOrder};

/// Everything that can be looked at: "domain.device_class" of Home Assistant, or the domain alone for all other classes of it. A
/// sensor of a class that is not here says nothing about the house, for example one for motion. The states are those of
/// https://www.home-assistant.io/integrations/binary_sensor, /lock and /cover. One that is not here is not in order.
/// The page knows the same kinds (remote_ui/src/modules/house/kinds.js), and test/house_kinds.json holds both to it.
const houseRules = <String, HouseRule>{
  'binary_sensor.smoke': (kind: HouseKind.smoke, states: {'on': HouseState.smoke, 'off': HouseState.inOrder}),
  'binary_sensor.carbon_monoxide': (kind: HouseKind.carbonMonoxide, states: {'on': HouseState.carbonMonoxide, 'off': HouseState.inOrder}),
  'binary_sensor.gas': (kind: HouseKind.gas, states: {'on': HouseState.gas, 'off': HouseState.inOrder}),
  'binary_sensor.moisture': (kind: HouseKind.water, states: {'on': HouseState.water, 'off': HouseState.inOrder}),
  'binary_sensor.lock': (kind: HouseKind.lock, states: {'on': HouseState.unlocked, 'off': HouseState.inOrder}),
  'binary_sensor.door': (kind: HouseKind.door, states: _contact),
  'binary_sensor.garage_door': (kind: HouseKind.garage, states: _contact),
  'binary_sensor.window': (kind: HouseKind.window, states: _contact),
  'binary_sensor.opening': (kind: HouseKind.opening, states: _contact),
  'binary_sensor.light': (kind: HouseKind.light, states: _onOff),
  'binary_sensor.power': (kind: HouseKind.device, states: _onOff),
  'binary_sensor.running': (kind: HouseKind.device, states: _onOff),
  'binary_sensor.': (kind: HouseKind.device, states: _onOff), // without a class
  'lock': (
    kind: HouseKind.lock,
    states: {
      'locked': HouseState.inOrder,
      'locking': HouseState.locking,
      'unlocked': HouseState.unlocked,
      'unlocking': HouseState.unlocking,
      'open': HouseState.unlatched,
      'opening': HouseState.unlatched,
      'jammed': HouseState.jammed,
    },
  ),
  'cover.door': (kind: HouseKind.door, states: _cover),
  'cover.garage': (kind: HouseKind.garage, states: _cover),
  'cover.gate': (kind: HouseKind.gate, states: _cover),
  'cover.window': (kind: HouseKind.window, states: _cover),
  'cover.awning': (kind: HouseKind.awning, states: _cover),
  'cover.blind': (kind: HouseKind.blind, states: _cover),
  'cover.shutter': (kind: HouseKind.blind, states: _cover),
  'cover.shade': (kind: HouseKind.blind, states: _cover),
  'cover.curtain': (kind: HouseKind.curtain, states: _cover),
  'cover': (kind: HouseKind.cover, states: _cover),
  'light': (kind: HouseKind.light, states: _onOff),
  'switch': (kind: HouseKind.device, states: _onOff),
  'input_boolean': (kind: HouseKind.device, states: _onOff),
};

HouseRule? houseRuleOf(String entityId, Object? deviceClass) {
  final domain = entityId.split('.').first;
  return houseRules['$domain.${deviceClass ?? ''}'] ?? houseRules[domain];
}

/// One of the things that the tile looks at.
///   name  '' when nobody knows it
///   kind  null for one that does not answer
typedef HouseThing = ({String name, HouseKind? kind, HouseState state, bool isSensor});

/// One line of the tile: a thing, or [count] of them with the same to say about all.
typedef HouseLine = ({HouseThing thing, int count});

/// How the house is. Two that are equal look the same, so that nothing is drawn while nothing changes.
@immutable
class HouseCheck {
  /// The words in the place of everything else, when nobody knows how the house is.
  final String? whyNot;

  /// Everything that is looked at, the most important first.
  final List<HouseThing> things;

  const HouseCheck._(this.whyNot, this.things);

  factory HouseCheck.of(List<HAConfiguredEntity> chosen, HAStates home) {
    final whyNot = switch (home.link) {
      _ when chosen.isEmpty => 'house_nothing_chosen',
      // What was closed when the connection was lost can be open now.
      _ when home.stale != null => 'house_no_connection',
      HALink.missing => 'ha_missing',
      HALink.refused => 'ha_refused',
      HALink.waiting => 'ha_waiting',
      HALink.live => chosen.every((thing) => home.asked.contains(thing.entityId)) ? null : 'ha_waiting',
    };
    if (whyNot != null) {
      return HouseCheck._(whyNot, const []);
    }
    final things = [for (final thing in chosen) _look(thing, home.entities[thing.entityId])].indexed.toList();
    int kindOf(HouseThing thing) => thing.kind?.index ?? -1;
    things.sort((a, b) {
      final byRank = a.$2.state.rank.index.compareTo(b.$2.state.rank.index);
      final byKind = byRank != 0 ? byRank : kindOf(a.$2).compareTo(kindOf(b.$2));
      return byKind != 0 ? byKind : a.$1.compareTo(b.$1); // then as they stand in the settings
    });
    return HouseCheck._(null, [for (final (_, thing) in things) thing]);
  }

  /// Only what says that it is in order is in order. Something that is gone, does not answer or says what nobody expects is not.
  static HouseThing _look(HAConfiguredEntity thing, HAEntity? entity) {
    final rule = entity == null ? null : houseRuleOf(thing.entityId, entity.attributes['device_class']);
    final state = rule?.states[entity!.state] ?? HouseState.silent;
    return (
      name: thing.name ?? entity?.friendlyName ?? '',
      kind: state == HouseState.silent ? null : rule!.kind,
      state: state,
      isSensor: thing.entityId.startsWith('binary_sensor.'),
    );
  }

  bool get isInOrder => whyNot == null && things.every((thing) => thing.state == HouseState.inOrder);

  /// What is not in order. All that do not answer stand in one line, and so do the things of the kinds in [together].
  List<HouseLine> lines({Set<HouseKind> together = const {}}) {
    final lines = <HouseLine>[];
    for (final thing in things.where((thing) => thing.state != HouseState.inOrder)) {
      final (thing: before, :count) = lines.lastOrNull ?? (thing: thing, count: 0);
      final isSame = count > 0 && before.state == thing.state && before.kind == thing.kind;
      if (isSame && (thing.state == HouseState.silent || together.contains(thing.kind))) {
        lines.last = (thing: (name: '', kind: thing.kind, state: thing.state, isSensor: before.isSensor && thing.isSensor), count: count + 1);
      } else {
        lines.add((thing: thing, count: 1));
      }
    }
    return lines;
  }

  @override
  bool operator ==(Object other) => other is HouseCheck && other.whyNot == whyNot && listEquals(other.things, things);

  @override
  int get hashCode => Object.hash(whyNot, Object.hashAll(things));
}
