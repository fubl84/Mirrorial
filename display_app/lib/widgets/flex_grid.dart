import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../festive/festive.dart';
import '../festive/room.dart';
import '../festive/words.dart';
import '../layout/layout_helpers.dart';
import '../services/config_service.dart';
import '../services/day_scene.dart';
import '../services/notes_service.dart';
import '../module_registry.dart';
import 'modules/daily_brief_module.dart';
import 'modules/rotating_module_container.dart';

class FlexGrid extends ConsumerWidget {
  const FlexGrid({super.key});

  static const Map<String, ({int columns, int rows})> _legacyReference = {
    'portrait': (columns: 4, rows: 8),
    'landscape': (columns: 6, rows: 4),
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final configAsync = ref.watch(configStreamProvider);
    final silent = ref.watch(silentPartsProvider);
    final needs = ref.watch(roomNeedsProvider);
    final scene = ref.watch(daySceneProvider);

    return configAsync.when(
      data: (config) {
        return LayoutBuilder(
          builder: (context, constraints) {
            final size = constraints.biggest;
            final grid = gridFor(config, size);
            final columns = grid['columns'] as int;
            final rows = grid['rows'] as int;
            final modules = (grid['modules'] as List).whereType<Map<String, dynamic>>().toList();
            final everyday = gridPlaces(grid, size);
            final festive = needs == null ? null : FestiveRoom.of(grid, size, needs);
            final legacyReference = _legacyReference[size.width > size.height ? 'landscape' : 'portrait']!;

            return Stack(
              key: ref.watch(wordPlacesProvider).grid,
              children: modules.indexed.map((entry) {
                final (index, configured) = entry;
                final shown = seenNow(configured, scene: scene, silent: silent);
                final module = shown ?? configured;
                final place = festive?.modules[index] ?? everyday[index];
                final w = math.max(1, (module['w'] as num?)?.toInt() ?? 1);
                final h = math.max(1, (module['h'] as num?)?.toInt() ?? 1) * (place.height / everyday[index].height);
                final logicalWidthUnits = math.max(1, ((w / columns) * legacyReference.columns).round());
                final logicalHeightUnits = math.max(1, ((h / rows) * legacyReference.rows).round());
                final align = module['align']?.toString() ?? 'stretch';
                final layoutData = ModuleLayoutData(
                  widthUnits: logicalWidthUnits,
                  heightUnits: logicalHeightUnits,
                  align: align,
                  bounds: place,
                );

                // A note is written on the glass itself.
                Widget shell(String type, Widget child) => _ModuleShell(
                      align: align,
                      hasFrame: scene != DayScene.night && type != 'notes',
                      inset: festive?.insets[index] ?? 0,
                      child: child,
                    );
                final type = module['type']?.toString() ?? '';
                final settings = (module['config'] as Map?)?.cast<String, dynamic>() ?? <String, dynamic>{};

                return Positioned.fromRect(
                  rect: place,
                  child: _Seen(
                    isSeen: shown != null,
                    leaves: scene != null,
                    comesAtOnce: scene == DayScene.night && getAllModules({'gridLayout': {'modules': [module]}}).any((each) => each['type'] == 'notes'),
                    child: type == 'module_rotator'
                        ? RotatingModuleContainer(config: settings, layoutData: layoutData, rootConfig: config, shell: shell)
                        : shell(type, buildModuleFromRegistry(type, settings, layoutData: layoutData, rootConfig: config)),
                  ),
                );
              }).toList(),
            );
          },
        );
      },
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, st) => Center(child: Text('Error: $e')),
    );
  }
}

/// What is not to be seen any more fades out as it was. With the times of day it then leaves the tree with its timers.
class _Seen extends StatefulWidget {
  final bool isSeen;
  final bool leaves;
  final bool comesAtOnce; // a note at night, when nothing moves
  final Widget child;

  const _Seen({required this.isSeen, required this.leaves, required this.comesAtOnce, required this.child});

  @override
  State<_Seen> createState() => _SeenState();
}

class _SeenState extends State<_Seen> {
  Widget? _last;

  @override
  Widget build(BuildContext context) {
    if (widget.isSeen || !widget.leaves) _last = widget.child;
    return AnimatedOpacity(
      opacity: widget.isSeen ? 1 : 0,
      duration: widget.isSeen && widget.comesAtOnce ? Duration.zero : briefFade,
      onEnd: () {
        if (!widget.isSeen && widget.leaves) setState(() => _last = null);
      },
      child: _last,
    );
  }
}

class _ModuleShell extends StatelessWidget {
  final String align;
  final bool hasFrame;
  final double inset; // from the top, in addition to the usual space
  final Widget child;

  const _ModuleShell({required this.align, required this.hasFrame, required this.inset, required this.child});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(modulePadding) + EdgeInsets.only(top: inset),
      decoration: BoxDecoration(
        color: hasFrame ? Colors.white.withValues(alpha: 0.03) : null,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: Colors.white.withValues(alpha: hasFrame ? 0.06 : 0)),
      ),
      child: AlignedModule(align: align, child: child),
    );
  }
}
