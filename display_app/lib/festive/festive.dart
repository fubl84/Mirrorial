/// The festive days on the mirror. Outside of them there is no layer, no timer and no picture.
///
/// Christmas has its days (season.dart), its room (room.dart) and a look (look.dart). A birthday can fall on the same day,
/// so it gets its own provider next to [christmasProvider], and its own layers.
library;

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../layout/layout_helpers.dart';
import '../services/config_service.dart';
import '../services/context_service.dart';
import '../services/slow_clock.dart';
import 'look.dart';
import 'looks/plain/plain.dart';
import 'room.dart';
import 'season.dart';

/// Pictures a second for everything festive.
const festivePace = 15.0;

/// Whether it is Christmas on the mirror: by the days of the settings, or because somebody tries it out.
final christmasProvider = Provider.autoDispose<bool>((ref) {
  final settings = ref.watch(configStreamProvider.select((config) => christmasSettings(config.value)));
  if (!settings.isEnabled && settings.tryOutUntil == null) return false;

  // The backend answers once a minute. Looking at the day again with it finds a clock that was wrong at the start of the
  // board, and most of the year no timer of our own is needed.
  ref.watch(contextSnapshotProvider);
  final now = ref.watch(briefClockProvider)();
  final next = settings.nextLook(now);
  if (next != null) {
    final timer = Timer(next.difference(now), ref.invalidateSelf);
    ref.onDispose(timer.cancel);
  }
  return settings.isOnAt(now);
});

/// The chosen look is plugged in here and nowhere else.
final christmasLookProvider = Provider.autoDispose<ChristmasLook>((ref) {
  final look = plainChristmas();
  ref.onDispose(look.dispose);
  return look;
});

/// What is behind the modules.
class FestiveBackground extends ConsumerWidget {
  const FestiveBackground({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!ref.watch(christmasProvider)) return const SizedBox.shrink();
    return Positioned.fill(child: _Moving(ref.watch(christmasLookProvider).snow));
  }
}

/// What is in front of the modules, in the room that they leave.
class FestiveForeground extends ConsumerWidget {
  const FestiveForeground({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(configStreamProvider).value;
    if (config == null || !ref.watch(christmasProvider)) return const SizedBox.shrink();
    final look = ref.watch(christmasLookProvider);
    return LayoutBuilder(
      builder: (context, constraints) {
        final size = constraints.biggest;
        final room = ChristmasRoom.of(gridFor(config, size), size);
        return Stack(
          children: [
            Positioned.fromRect(rect: room.scene, child: _Moving(look.scene)),
            Positioned.fromRect(rect: room.lights, child: _Moving(look.lights)),
          ],
        );
      },
    );
  }
}

class _Moving extends ConsumerWidget {
  final FestivePaint picture;

  const _Moving(this.picture);

  @override
  Widget build(BuildContext context, WidgetRef ref) => RepaintBoundary(
        child: CustomPaint(
          size: Size.infinite,
          willChange: true,
          painter: _FestivePainter(picture, ref.watch(slowClockProvider).pace(festivePace)),
        ),
      );
}

class _FestivePainter extends CustomPainter {
  final FestivePaint picture;
  final ValueListenable<double> clock;

  _FestivePainter(this.picture, this.clock) : super(repaint: clock);

  @override
  void paint(Canvas canvas, Size size) => picture(canvas, size, clock.value);

  @override
  bool shouldRepaint(_FestivePainter old) => old.picture != picture;
}
