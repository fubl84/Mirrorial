import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../layout/layout_helpers.dart';
import '../../services/display_preferences.dart';
import '../../services/ha_service.dart';
import '../more_label.dart';
import '../stale_badge.dart';
import 'ha_tile.dart';

class HomeAssistantModule extends ConsumerWidget {
  final Map config;
  final ModuleLayoutData? layoutData;
  final Map<String, dynamic>? rootConfig;

  const HomeAssistantModule({super.key, required this.config, this.layoutData, this.rootConfig});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final home = ref.watch(haProvider);
    final isEnabled = config['enabled'] != false;
    final configuredEntities = parseConfiguredHAEntities(config);
    final density = layoutData?.density ?? ModuleVisualDensity.medium;
    final heightUnits = layoutData?.heightUnits ?? 1;
    final locale = resolveDisplayLocale(rootConfig);

    if (!isEnabled) {
      return Center(child: Text(translateDisplayLabel('ha_off', locale), style: const TextStyle(color: Colors.grey)));
    }

    if (configuredEntities.isEmpty) {
      return Center(child: Text(translateDisplayLabel('ha_no_tiles', locale), style: const TextStyle(color: Colors.grey)));
    }

    final tiles = LayoutBuilder(
      builder: (context, constraints) {
        final spacing = density == ModuleVisualDensity.compact ? 10.0 : 12.0;
        final showHeader =
            density != ModuleVisualDensity.compact && heightUnits > 1;
        final availableWidth =
            constraints.maxWidth.isFinite ? constraints.maxWidth : 280.0;
        final availableHeight =
            constraints.maxHeight.isFinite ? constraints.maxHeight : 220.0;
        final headerHeight = showHeader ? 42.0 : 0.0;
        final contentHeight = math.max(1.0, availableHeight - headerHeight);
        _TileGrid gridWithin(double height) => _TileGrid.fit(
              tiles: configuredEntities,
              width: availableWidth,
              height: height,
              spacing: spacing,
              rows: heightUnits > 1 ? 2 : 1,
            );
        const moreHeight = 30.0;
        final whole = gridWithin(contentHeight);
        // Whoever has put a tile there wants to know why it is not on the mirror.
        final saysMore = whole.placements.length < configuredEntities.length && contentHeight >= _TileGrid.smallestInOneRow + moreHeight;
        final grid = saysMore ? gridWithin(contentHeight - moreHeight) : whole;
        final hiddenCount = configuredEntities.length - grid.placements.length;

        final alignment = alignmentOf(layoutData?.align);
        final side = Alignment(alignment?.x ?? -1, 0);
        final places = grid.placesIn(Size(availableWidth, contentHeight - (saysMore ? moreHeight : 0)), spacing, alignment);

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (showHeader) ...[
              Align(
                alignment: side,
                child: Text(
                  'Smart Home',
                  style: Theme.of(context)
                      .textTheme
                      .titleLarge
                      ?.copyWith(fontWeight: FontWeight.w600),
                ),
              ),
              const SizedBox(height: 12),
            ],
            Expanded(
              child: Stack(
                children: [
                  for (final (index, placement) in grid.placements.indexed)
                    Positioned.fromRect(
                      rect: places[index],
                      child: HATileView(
                        tile: placement.tile,
                        entity: home.entities[placement.tile.entityId],
                        size: placement.size,
                        cell: grid.cell,
                        missing: translateDisplayLabel(_whyMissing(home, placement.tile), locale),
                        locale: locale,
                      ),
                    ),
                ],
              ),
            ),
            if (saysMore)
              SizedBox(
                height: moreHeight,
                child: Align(alignment: Alignment(side.x, 1), child: MoreLabel(count: hiddenCount, locale: locale)),
              ),
          ],
        );
      },
    );

    return StaleBadge(
      stale: home.stale,
      locale: locale,
      use24HourFormat: resolveUse24HourFormat(null, rootConfig),
      child: tiles,
    );
  }
}

String _whyMissing(HAStates home, HAConfiguredEntity tile) => switch (home.link) {
      HALink.missing => 'ha_missing',
      HALink.refused => 'ha_refused',
      HALink.waiting => 'ha_waiting',
      HALink.live => home.entities.containsKey(tile.entityId) ? 'ha_unavailable' : 'ha_not_found',
    };

/// A tile and the cells that it covers.
class _Placement {
  final HAConfiguredEntity tile;
  final HATileDisplayType size;
  final int column;
  final int row;

  const _Placement(this.tile, this.size, this.column, this.row);

  static (int, int) spanOf(HATileDisplayType size) => switch (size) {
        HATileDisplayType.small => (1, 1),
        HATileDisplayType.medium => (2, 1),
        HATileDisplayType.large => (2, 2),
      };
}

/// Tried one after the other. A later one is only taken when it shows more tiles.
enum _Filling {
  /// From left to right and from top to bottom, exactly as the family has put them.
  inOrder,

  /// The same, but a tile may slip into a gap that an earlier one has left.
  closingGaps,

  /// The order that leaves the fewest gaps: large tiles first, or in a single row the small ones.
  packed,
}

/// The tiles of the module in rows of square cells, as large as there is room.
class _TileGrid {
  final List<_Placement> placements;
  final double cell;

  const _TileGrid(this.placements, this.cell);

  static const _empty = _TileGrid([], 0);
  static const smallestInOneRow = 44.0;
  static const _smallest = 58.0;

  /// With [rows] rows, and with more of them only as long as that shows more tiles.
  factory _TileGrid.fit({
    required List<HAConfiguredEntity> tiles,
    required double width,
    required double height,
    required double spacing,
    required int rows,
  }) {
    var best = _TileGrid._withRows(tiles: tiles, width: width, height: height, spacing: spacing, rows: rows);
    for (var more = rows + 1; best.placements.length < tiles.length && more * (_smallest + spacing) - spacing <= height; more += 1) {
      final next = _TileGrid._withRows(tiles: tiles, width: width, height: height, spacing: spacing, rows: more);
      if (next.placements.length > best.placements.length) {
        best = next;
      }
    }
    return best;
  }

  factory _TileGrid._withRows({
    required List<HAConfiguredEntity> tiles,
    required double width,
    required double height,
    required double spacing,
    required int rows,
  }) {
    final smallestCell = rows == 1 ? smallestInOneRow : _smallest;
    final mostColumns = math.min(10, tiles.length * 2);
    var best = _empty;
    for (final filling in _Filling.values) {
      var ofThisFilling = _empty;
      for (var columns = 1; columns <= mostColumns; columns += 1) {
        final cell = math.min((width - (columns - 1) * spacing) / columns, (height - (rows - 1) * spacing) / rows);
        if (cell < smallestCell) {
          break;
        }
        final placements = _place(tiles, filling, columns: columns, rows: rows);
        final isBetter = placements.length > ofThisFilling.placements.length ||
            (placements.length == ofThisFilling.placements.length && cell > ofThisFilling.cell);
        if (isBetter) {
          ofThisFilling = _TileGrid(placements, cell);
        }
      }
      if (ofThisFilling.placements.length > best.placements.length) {
        best = ofThisFilling;
      }
    }
    // Not even one tile has room: the first one, as small as it has to be.
    return best.placements.isNotEmpty
        ? best
        : _TileGrid([_Placement(tiles.first, HATileDisplayType.small, 0, 0)], math.max(36, math.min(width, height)));
  }

  static List<_Placement> _place(List<HAConfiguredEntity> tiles, _Filling filling, {required int columns, required int rows}) {
    // One row has no room for a square of four cells.
    HATileDisplayType sizeOf(HAConfiguredEntity tile) =>
        rows == 1 && tile.displayType == HATileDisplayType.large ? HATileDisplayType.medium : tile.displayType;

    final taken = List.generate(rows, (_) => List.filled(columns, false));
    final placements = <_Placement>[];
    final sizes = rows == 1 ? HATileDisplayType.values : HATileDisplayType.values.reversed;
    final queue = filling == _Filling.packed ? [for (final size in sizes) ...tiles.where((tile) => sizeOf(tile) == size)] : tiles;
    var next = 0;
    for (final tile in queue) {
      final size = sizeOf(tile);
      final (width, height) = _Placement.spanOf(size);
      final from = filling == _Filling.inOrder ? next : 0;
      final found = [for (var index = from; index < rows * columns; index += 1) index].where((index) {
        final (column, row) = (index % columns, index ~/ columns);
        return column + width <= columns &&
            row + height <= rows &&
            [for (var r = row; r < row + height; r += 1) ...taken[r].getRange(column, column + width)].every((isTaken) => !isTaken);
      }).firstOrNull;
      if (found == null) {
        if (filling == _Filling.inOrder) {
          break; // what is hidden is the end of the list
        }
        continue;
      }
      final (column, row) = (found % columns, found ~/ columns);
      for (var r = row; r < row + height; r += 1) {
        taken[r].fillRange(column, column + width, true);
      }
      placements.add(_Placement(tile, size, column, row));
      next = found + 1;
    }
    return placements;
  }

  /// Where the tiles stand in [room]. They stay together at [alignment], or without one they get wider until they fill the width.
  List<Rect> placesIn(Size room, double spacing, Alignment? alignment) {
    double lengthOf(int cells, double cell) => cells * cell + (cells - 1) * spacing;
    final spans = [for (final placement in placements) _Placement.spanOf(placement.size)];
    final columns = [for (final (index, placement) in placements.indexed) placement.column + spans[index].$1].reduce(math.max);
    final rows = [for (final (index, placement) in placements.indexed) placement.row + spans[index].$2].reduce(math.max);
    final width = alignment == null ? math.max(cell, (room.width - (columns - 1) * spacing) / columns) : cell;
    final corner = (alignment ?? Alignment.topLeft).inscribe(Size(lengthOf(columns, width), lengthOf(rows, cell)), Offset.zero & room).topLeft;
    return [
      for (final (index, placement) in placements.indexed)
        corner + Offset(placement.column * (width + spacing), placement.row * (cell + spacing)) & Size(lengthOf(spans[index].$1, width), lengthOf(spans[index].$2, cell)),
    ];
  }
}
