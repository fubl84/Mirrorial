import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../festive/festive.dart';
import '../festive/room.dart';
import '../festive/words.dart';
import '../layout/layout_helpers.dart';
import '../services/config_service.dart';
import '../services/context_service.dart';
import '../services/day_scene.dart';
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
    final isBriefEmpty = ref.watch(visibleBriefProvider.select((card) => card.isEmpty));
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
                final shown = seenNow(configured, scene: scene, isBriefEmpty: isBriefEmpty);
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

                return Positioned.fromRect(
                  rect: place,
                  child: _Seen(
                    isSeen: shown != null,
                    leaves: scene != null,
                    child: _ModuleShell(
                      align: align,
                      hasFrame: scene != DayScene.night,
                      inset: festive?.insets[index] ?? 0,
                      child: module['type']?.toString() == 'module_rotator'
                          ? RotatingModuleContainer(
                              config: (module['config'] as Map?)?.cast<String, dynamic>() ?? <String, dynamic>{},
                              layoutData: layoutData,
                              rootConfig: config,
                            )
                          : buildModuleFromRegistry(
                              module['type']?.toString() ?? '',
                              (module['config'] as Map?)?.cast<String, dynamic>() ?? <String, dynamic>{},
                              layoutData: layoutData,
                              rootConfig: config,
                            ),
                    ),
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
  final Widget child;

  const _Seen({required this.isSeen, required this.leaves, required this.child});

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
      duration: briefFade,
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
    final alignment = switch (align) {
      'start' => Alignment.topLeft,
      'center' => Alignment.center,
      'end' => Alignment.bottomRight,
      _ => Alignment.center,
    };

    return Container(
      padding: const EdgeInsets.all(modulePadding) + EdgeInsets.only(top: inset),
      decoration: BoxDecoration(
        color: hasFrame ? Colors.white.withValues(alpha: 0.03) : null,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: Colors.white.withValues(alpha: hasFrame ? 0.06 : 0)),
      ),
      child: align == 'stretch'
          ? child
          : Align(
              alignment: alignment,
              child: child,
            ),
    );
  }
}
