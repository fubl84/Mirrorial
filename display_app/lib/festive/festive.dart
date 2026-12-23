/// The festive days on the mirror. Outside of them there is no layer, no timer and no picture.
///
/// Christmas has its days (season.dart), its evening (eve.dart), its room (room.dart) and a look (look.dart). A birthday can fall on the same day,
/// so it gets its own provider next to [christmasProvider], and its own layers.
library;

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../layout/layout_helpers.dart';
import '../services/config_service.dart';
import '../services/context_service.dart';
import '../services/display_preferences.dart';
import '../services/slow_clock.dart';
import 'eve.dart';
import 'look.dart';
import 'looks/night_village/night_village.dart';
import 'looks/paper_lantern/paper_lantern.dart';
import 'room.dart';
import 'season.dart';
import 'tree_glow.dart';
import 'words.dart';

/// Pictures a second for everything festive.
const festivePace = 15.0;

/// What of Christmas is on the mirror, by the days of the settings or because somebody tries it out. Null when it is off.
final christmasProvider = Provider.autoDispose<Christmas?>((ref) {
  // Until the settings are here nobody knows whether Christmas is on, nor which look to prepare.
  final settings = ref.watch(configStreamProvider.select((config) => config.hasValue ? christmasSettings(config.value) : null));
  if (settings == null || !settings.isEnabled && settings.tryOut == null) return null;

  // The backend answers once a minute. Looking at the day again with it finds a clock that was wrong at the start of the
  // board, and most of the year no timer of our own is needed.
  ref.watch(contextSnapshotProvider);
  final now = ref.watch(briefClockProvider)();
  final next = settings.nextLook(now);
  if (next != null) {
    final timer = Timer(next.difference(now), ref.invalidateSelf);
    ref.onDispose(timer.cancel);
  }
  return settings.at(now);
});

/// The chosen look. Nothing of the other one is drawn or kept.
final christmasLookProvider = Provider.autoDispose<ChristmasLook>((ref) {
  final look = switch (ref.watch(christmasProvider.select((christmas) => christmas?.look))) {
    LookName.paper => PaperLantern(),
    LookName.village || null => NightVillage(),
  };
  ref.onDispose(look.dispose);
  return look;
});

final _entranceProvider = Provider.autoDispose((ref) {
  ref.watch(christmasLookProvider);
  return _Entrance();
});

/// The way of a look to the glass. Its pictures take the small board a moment, so they are drawn while nothing of the look is
/// shown. Then all of it fades in together.
class _Entrance {
  static const _fade = 2.5; // seconds

  /// The first picture of the mirror draws what is kept. Two can be under way at once, so with the next but one the graphics
  /// chip is done with it.
  static const _unseen = 3;

  int _drawn = 0;
  double? _last;
  double? _start;

  double shownAt(double seconds) {
    if (seconds != _last) _drawn++;
    _last = seconds;
    if (_drawn <= _unseen) return 0;
    return Curves.easeInOut.transform(((seconds - (_start ??= seconds)) / _fade).clamp(0.0, 1.0));
  }
}

/// What is behind the modules: the landscape and the snow in front of it.
class FestiveBackground extends ConsumerWidget {
  const FestiveBackground({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final christmas = ref.watch(christmasProvider);
    if (christmas == null) return const SizedBox.shrink();
    final look = ref.watch(christmasLookProvider);
    final eve = _eveOf(christmas, ref.watch(briefClockProvider));
    final words = ref.watch(wordPlacesProvider);
    return Positioned.fill(
      child: _InTheRoom(
        layers: (room) => [
          Positioned.fromRect(
            rect: room.scene,
            child: _Moving((canvas, size, seconds, shown) => look.paintScene(canvas, size, seconds, shown: shown, tree: eve?.call().tree ?? TreeGlow.lit)),
          ),
          Positioned.fill(
            child: _Moving((canvas, size, seconds, shown) {
              final written = eve?.call().written ?? 0;
              final greeting = written == 0 ? null : room.greeting;
              look.paintSnow(canvas, size, seconds, shown: shown, words: [
                ...words.at(seconds),
                if (greeting != null) Rect.fromLTWH(greeting.left, greeting.top, greeting.width * written, greeting.height),
              ]);
            }),
          ),
        ],
      ),
    );
  }
}

/// What is in front of the modules, in the room that they leave.
class FestiveForeground extends ConsumerWidget {
  const FestiveForeground({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final christmas = ref.watch(christmasProvider);
    if (christmas == null) return const SizedBox.shrink();
    final look = ref.watch(christmasLookProvider);
    final eve = _eveOf(christmas, ref.watch(briefClockProvider));
    final greeting = translateDisplayLabel('merry_christmas', resolveDisplayLocale(ref.watch(configStreamProvider).value));
    return _InTheRoom(
      layers: (room) => [
        if (room.greeting case final place? when eve != null)
          Positioned.fromRect(
            rect: place,
            child: _Moving((canvas, size, seconds, shown) {
              final now = eve();
              look.paintGreeting(canvas, size, seconds, greeting, shown: shown * now.shown, written: now.written);
            }),
          ),
        Positioned.fromRect(
          rect: room.lights,
          child: _Moving((canvas, size, seconds, shown) => look.paintLights(canvas, size, seconds, shown: shown)),
        ),
      ],
    );
  }
}

/// The evening as it is at the moment of the call, so that it needs no timer and follows a clock that is set right. Null when
/// it is not Christmas Eve.
Eve Function()? _eveOf(Christmas christmas, DateTime Function() clock) => switch (christmas.treeLightsUp) {
      null => null,
      final light => () => eveAt(clock().difference(light)),
    };

class _InTheRoom extends ConsumerWidget {
  final List<Widget> Function(ChristmasRoom room) layers;

  const _InTheRoom({required this.layers});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(configStreamProvider).value;
    final isEve = ref.watch(christmasProvider)?.treeLightsUp != null;
    if (config == null) return const SizedBox.shrink();
    return LayoutBuilder(
      builder: (context, constraints) => Stack(
        children: layers(ChristmasRoom.of(gridFor(config, constraints.biggest), constraints.biggest, isEve: isEve)),
      ),
    );
  }
}

typedef _FestivePaint = void Function(Canvas canvas, Size size, double seconds, double shown);

class _Moving extends ConsumerWidget {
  final _FestivePaint paint;

  const _Moving(this.paint);

  @override
  Widget build(BuildContext context, WidgetRef ref) => RepaintBoundary(
        child: CustomPaint(
          size: Size.infinite,
          willChange: true,
          painter: _FestivePainter(paint, ref.watch(_entranceProvider), ref.watch(slowClockProvider).pace(festivePace)),
        ),
      );
}

class _FestivePainter extends CustomPainter {
  final _FestivePaint picture;
  final _Entrance entrance;
  final ValueListenable<double> clock;

  _FestivePainter(this.picture, this.entrance, this.clock) : super(repaint: clock);

  @override
  void paint(Canvas canvas, Size size) => picture(canvas, size, clock.value, entrance.shownAt(clock.value));

  @override
  bool shouldRepaint(_FestivePainter old) => old.picture != picture || old.entrance != entrance;
}
