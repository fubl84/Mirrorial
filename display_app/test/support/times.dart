import 'dart:convert';
import 'dart:io';

import 'package:mirrorial_display/services/day_scene.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

final Map<String, dynamic> _types = (jsonDecode(File('../backend/test/fixtures/contract/settings.json').readAsStringSync()) as Map<String, dynamic>)['moduleTypes'];

/// [config] with the times of day switched on, as forDisplay writes it: each part has the times of its type, or those in [seen].
Map<String, dynamic> withTimes(Map<String, dynamic> config, {Map<String, dynamic>? now, int light = 50, Map<String, Set<DayScene>> seen = const {}, Map<String, dynamic>? festive}) {
  Map<String, dynamic> timed(Map<String, dynamic> part) {
    final type = part['type'] as String, settings = (part['config'] as Map?)?.cast<String, dynamic>();
    final own = seen[type];
    return {
      ...part,
      if (type == 'module_rotator')
        'config': {...?settings, 'modules': [for (final page in settings!['modules'] as List) timed((page as Map).cast<String, dynamic>())]}
      else
        'seen': own == null ? (_types[type] as Map)['seen'] : {for (final scene in DayScene.values) scene.name: own.contains(scene)},
    };
  }

  final grid = config['gridLayout'] as Map<String, dynamic>;
  return {
    ...config,
    if (festive != null) 'festive': festive,
    'scenes': {'enabled': true, 'starts': {'morning': '05:00', 'day': '11:00', 'night': '21:30'}, 'nightLight': light, if (now != null) 'now': now},
    'gridLayout': {...grid, 'modules': [for (final part in grid['modules'] as List) timed((part as Map).cast<String, dynamic>())]},
  };
}

const always = {DayScene.morning, DayScene.day, DayScene.night};

/// A board that asked the internet for the time, or has not yet.
Override clockIsSure(bool Function() isSure) => clockIsSureProvider.overrideWithValue(isSure);
