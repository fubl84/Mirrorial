import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../services/day_scene.dart';

Map<String, dynamic> _normalizeRotatorChildModule(Map<String, dynamic>? module, {int index = 0}) {
  // Every kind can take turns, only not one that takes turns itself. What there is, is in module_registry.dart.
  final type = switch (module?['type']?.toString()) {
    null || '' || 'module_rotator' => 'clock',
    final known => known,
  };
  final align = switch (module?['align']?.toString()) {
    'start' => 'start',
    'center' => 'center',
    'end' => 'end',
    _ => 'stretch',
  };

  return {
    'id': module?['id']?.toString() ?? 'rotator_${type}_${index + 1}',
    'type': type,
    'align': align,
    'config': (module?['config'] as Map?)?.cast<String, dynamic>() ?? <String, dynamic>{},
    'seen': module?['seen'],
  };
}

Map<String, dynamic> _normalizeRotatorConfig(Map<String, dynamic>? config) {
  final rawModules = (config?['modules'] as List? ?? [])
      .whereType<Map>()
      .map((module) => module.cast<String, dynamic>())
      .toList();
  final normalizedChildren = rawModules
      .asMap()
      .entries
      .map((entry) => _normalizeRotatorChildModule(entry.value, index: entry.key))
      .take(3)
      .toList();

  return {
    'rotationSeconds': ((config?['rotationSeconds'] as num?)?.toInt() ?? 10).clamp(3, 120),
    'animation': switch (config?['animation']?.toString()) {
      'blend' => 'blend',
      'lift' => 'lift',
      'none' => 'none',
      _ => 'swipe',
    },
    'modules': normalizedChildren,
  };
}

Map<String, dynamic> normalizeGridModuleData(Map<String, dynamic> module) {
  final type = module['type']?.toString() ?? '';
  final normalized = {
    ...module,
    'id': module['id']?.toString() ?? type,
    'type': type,
    'config': (module['config'] as Map?)?.cast<String, dynamic>() ?? <String, dynamic>{},
  };

  if (type == 'module_rotator') {
    return {
      ...normalized,
      'align': 'stretch',
      'config': _normalizeRotatorConfig(normalized['config'] as Map<String, dynamic>),
    };
  }

  return {
    ...normalized,
    'align': switch (module['align']?.toString()) {
      'start' => 'start',
      'center' => 'center',
      'end' => 'end',
      _ => 'stretch',
    },
  };
}

/// Whether the daily brief is empty, and whether there is no note.
typedef SilentParts = ({bool brief, bool notes});

/// [module] as it is to be seen now, or null when nothing of it is: at another time of day, or while the daily brief or the notes
/// have nothing to say. A rotator goes on without such a page, so that nobody looks at an empty one. Without any page it shows no
/// frame either.
Map<String, dynamic>? seenNow(Map<String, dynamic> module, {required DayScene? scene, required SilentParts silent}) {
  bool isSilent(Object? type) => switch (type) { 'daily_brief' => silent.brief, 'notes' => silent.notes, _ => false };
  bool isSeen(Map each) => !isSilent(each['type']) && !(scene != null && (each['seen'] as Map?)?[scene.name] == false);
  if (module['type'] != 'module_rotator') {
    return isSeen(module) ? module : null;
  }
  final config = module['config'] as Map<String, dynamic>;
  final pages = (config['modules'] as List).cast<Map>().where(isSeen).toList();
  return pages.isEmpty ? null : {...module, 'config': {...config, 'modules': pages}};
}

List<Map<String, dynamic>> _flattenModules(Iterable<Map<String, dynamic>> modules) {
  final flattened = <Map<String, dynamic>>[];

  for (final module in modules) {
    final normalized = normalizeGridModuleData(module);
    flattened.add(normalized);
    if (normalized['type'] == 'module_rotator') {
      final config = normalized['config'] as Map<String, dynamic>? ?? <String, dynamic>{};
      final nested = (config['modules'] as List? ?? [])
          .whereType<Map>()
          .map((child) => child.cast<String, dynamic>());
      flattened.addAll(_flattenModules(nested));
    }
  }

  return flattened;
}

List<Map<String, dynamic>> getAllModules(Map<String, dynamic> config) {
  final gridLayouts = config['gridLayouts'];
  final layoutModules = <Map<String, dynamic>>[];

  if (gridLayouts is Map) {
    for (final layout in gridLayouts.values) {
      if (layout is Map && layout['modules'] is List) {
        layoutModules.addAll(
          (layout['modules'] as List)
              .whereType<Map>()
              .map((module) => module.cast<String, dynamic>()),
        );
      }
    }
  }

  final gridModules = layoutModules.isNotEmpty
      ? layoutModules
      : (config['gridLayout']?['modules'] as List?);
  if (gridModules is List) {
    return _flattenModules(
      gridModules.whereType<Map>().map((module) => module.cast<String, dynamic>()),
    );
  }

  return [];
}

Map<String, dynamic> normalizeGridLayout(Map<String, dynamic> config, {String orientation = 'portrait'}) {
  final rawGridLayouts = config['gridLayouts'];
  final rawGrid = rawGridLayouts is Map
      ? (rawGridLayouts[orientation] is Map
          ? (rawGridLayouts[orientation] as Map).cast<String, dynamic>()
          : config['gridLayout'])
      : config['gridLayout'];
  if (rawGrid is Map) {
    return {
      'template': rawGrid['template'] ?? 'portrait_focus',
      'columns': ((rawGrid['columns'] as num?)?.toInt() ?? 4).clamp(1, 48),
      'rows': ((rawGrid['rows'] as num?)?.toInt() ?? 8).clamp(1, 96),
      'gap': ((rawGrid['gap'] as num?)?.toDouble() ?? 16).clamp(0, 64),
      'modules': (rawGrid['modules'] as List? ?? [])
          .whereType<Map>()
          .map((module) => normalizeGridModuleData(module.cast<String, dynamic>()))
          .toList(),
    };
  }

  return {
    'template': 'portrait_focus',
    'columns': 4,
    'rows': 8,
    'gap': 16.0,
    'modules': <Map<String, dynamic>>[],
  };
}

/// The layout for a mirror of this size.
Map<String, dynamic> gridFor(Map<String, dynamic> config, Size size) =>
    normalizeGridLayout(config, orientation: size.width > size.height ? 'landscape' : 'portrait');

double gridGap(Map<String, dynamic> grid) => (grid['gap'] as num).toDouble().clamp(0.0, 48.0);

/// The space between the edge of a module and its content.
const modulePadding = 16.0;

/// Where the modules of [grid] stand, in their order.
List<Rect> gridPlaces(Map<String, dynamic> grid, Size size) {
  final columns = grid['columns'] as int;
  final rows = grid['rows'] as int;
  final gap = gridGap(grid);
  final cellWidth = math.max(1.0, (size.width - ((columns + 1) * gap)) / columns);
  final cellHeight = math.max(1.0, (size.height - ((rows + 1) * gap)) / rows);
  int cells(Map module, String key, int least) => math.max(least, (module[key] as num?)?.toInt() ?? least);

  return [
    for (final module in (grid['modules'] as List).cast<Map>())
      Rect.fromLTWH(
        gap + (((module['x'] as num?)?.toInt() ?? 0) * (cellWidth + gap)),
        gap + (((module['y'] as num?)?.toInt() ?? 0) * (cellHeight + gap)),
        (cells(module, 'w', 1) * (cellWidth + gap)) - gap,
        (cells(module, 'h', 1) * (cellHeight + gap)) - gap,
      ),
  ];
}

/// Where the content of a module stands that does not fill it. Null when it is to have the full width.
Alignment? alignmentOf(String? align) => switch (align) {
      'start' => Alignment.topLeft,
      'center' => Alignment.center,
      'end' => Alignment.bottomRight,
      _ => null,
    };

/// Puts [child] where the settings want it, on the grid and as a page that takes turns.
class AlignedModule extends StatelessWidget {
  final String align;
  final Widget child;

  const AlignedModule({super.key, required this.align, required this.child});

  @override
  Widget build(BuildContext context) => switch (alignmentOf(align)) {
        null => child,
        final alignment => Align(alignment: alignment, child: child),
      };
}

enum ModuleVisualDensity { compact, medium, expanded }

class ModuleLayoutData {
  final int widthUnits;
  final int heightUnits;
  final String align;
  final Rect bounds;

  const ModuleLayoutData({
    required this.widthUnits,
    required this.heightUnits,
    required this.align,
    required this.bounds,
  });

  ModuleLayoutData copyWith({
    int? widthUnits,
    int? heightUnits,
    String? align,
    Rect? bounds,
  }) {
    return ModuleLayoutData(
      widthUnits: widthUnits ?? this.widthUnits,
      heightUnits: heightUnits ?? this.heightUnits,
      align: align ?? this.align,
      bounds: bounds ?? this.bounds,
    );
  }

  double get areaUnits => widthUnits * heightUnits.toDouble();

  ModuleVisualDensity get density {
    if (areaUnits >= 9 || widthUnits >= 4 || heightUnits >= 4) {
      return ModuleVisualDensity.expanded;
    }
    if (areaUnits >= 4) {
      return ModuleVisualDensity.medium;
    }
    return ModuleVisualDensity.compact;
  }
}
