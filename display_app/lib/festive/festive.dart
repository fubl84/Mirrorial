/// The festive days on the mirror. Outside of them there is no layer, no timer and no picture.
///
/// Christmas has its days (season.dart), its evening (eve.dart) and a look (look.dart). A birthday can fall on the same day, so it
/// has its own provider and its own layer (birthday/birthday.dart). Both share the clock and the room (room.dart).
library;

import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../layout/layout_helpers.dart';
import '../services/config_service.dart';
import '../services/context_service.dart';
import '../services/day_scene.dart';
import '../services/display_preferences.dart';
import '../services/slow_clock.dart';
import 'birthday/birthday.dart';
import 'birthday/birthdays.dart';
import 'birthday/party_day.dart';
import 'entrance.dart';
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

/// Pictures a second of what stands still and yet makes room for the words of the modules.
const stillPace = 0.5;

/// The second that is drawn as long as nothing moves.
const stillMoment = 12.0;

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

/// Whether the festive days move. If not, all of them stand there as one picture, without snow, guests and fireworks.
final festiveMovesProvider = Provider.autoDispose<bool>((ref) {
  final (:moves, :tryOut) = ref.watch(configStreamProvider.select((config) => movementOf(config.value)));
  final now = ref.watch(briefClockProvider)();
  if (tryOut == null || !isTriedOutAt(now, tryOut.until)) return moves;
  final timer = Timer(tryOut.until.difference(now), ref.invalidateSelf);
  ref.onDispose(timer.cancel);
  return tryOut.moves;
});

/// Whether the tree of Christmas Eve is lit. Only asked for when nothing moves: then no picture comes by itself to show it.
final _isTreeLitProvider = Provider.autoDispose<bool>((ref) {
  final evening = ref.watch(christmasProvider.select((christmas) => christmas?.evening));
  if (evening == null) return true;
  ref.watch(contextSnapshotProvider);
  final now = ref.watch(briefClockProvider)();
  if (!now.isBefore(evening.lightsUp)) return true;
  final timer = Timer(evening.lightsUp.difference(now), ref.invalidateSelf);
  ref.onDispose(timer.cancel);
  return false;
});

/// The room that the festive days need. Null when the modules stand as ever, as they do at night.
final roomNeedsProvider = Provider.autoDispose<RoomNeeds?>((ref) {
  if (ref.watch(daySceneProvider) == DayScene.night) return null;
  final christmas = ref.watch(christmasProvider);
  final (:isNear, :isToday) = ref.watch(partyProvider.select((party) => (isNear: party != null, isToday: party?.today.isNotEmpty ?? false)));
  final needsShelf = isNear && ref.watch(clockIsFullProvider), needsGreeting = isToday || christmas?.evening != null;
  return christmas == null && !needsShelf && !needsGreeting ? null : (scene: christmas != null, greeting: needsGreeting, shelf: needsShelf);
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
  return Entrance();
});

/// What is behind the modules: the landscape and the snow in front of it.
class FestiveBackground extends ConsumerWidget {
  const FestiveBackground({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final christmas = ref.watch(christmasProvider);
    if (christmas == null) return const SizedBox.shrink();
    final look = ref.watch(christmasLookProvider);
    final moves = ref.watch(festiveMovesProvider);
    final now = ref.watch(briefClockProvider), eve = _eveOf(ref, christmas);
    final words = ref.watch(wordPlacesProvider);
    final party = ref.watch(partyProvider);
    final birthday = party == null ? null : ref.watch(partyTableProvider), day = party == null || party.today.isEmpty ? null : ref.watch(partyDayProvider);
    return Positioned.fill(
      child: _InTheRoom(
        layers: (room) => [
          Positioned.fromRect(
            rect: room.scene!,
            child: _Moving((canvas, size, seconds, shown) => look.paintScene(canvas, size, seconds, shown: shown, tree: eve?.call().tree ?? TreeGlow.lit)),
          ),
          if (moves) Positioned.fill(
            child: _Moving((canvas, size, seconds, shown) {
              final written = _takingTurns(eve?.call(), day, party, christmas, now(), moves: true).written;
              final greeting = written == 0 ? null : room.greeting;
              look.paintSnow(canvas, size, seconds, shown: shown, words: [
                ...words.at(seconds),
                ...birthday?.line ?? const [],
                ...day?.greeting ?? const [],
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
    final moves = ref.watch(festiveMovesProvider);
    final now = ref.watch(briefClockProvider), eve = _eveOf(ref, christmas);
    final party = ref.watch(partyProvider), day = party == null || party.today.isEmpty ? null : ref.watch(partyDayProvider);
    final greeting = translateDisplayLabel('merry_christmas', resolveDisplayLocale(ref.watch(configStreamProvider).value));
    return _InTheRoom(
      layers: (room) => [
        if (room.greeting case final place? when eve != null)
          Positioned.fromRect(
            rect: place,
            child: _Moving(takesTurns: day != null, (canvas, size, seconds, shown) {
              final (:written, shown: visible) = _takingTurns(eve(), day, party, christmas, now(), moves: moves);
              look.paintGreeting(canvas, size, seconds, greeting, shown: shown * visible, written: written);
            }),
          ),
        Positioned.fromRect(
          rect: room.lights!,
          child: _Moving((canvas, size, seconds, shown) => look.paintLights(canvas, size, seconds, shown: shown)),
        ),
      ],
    );
  }
}

/// The evening as it is at the moment of the call, so that it needs no timer and follows a clock that is set right. Null when
/// it is not Christmas Eve. When nothing moves, the tree is dark or lit and the greeting is there or not, with nothing in between.
Eve Function()? _eveOf(WidgetRef ref, Christmas christmas) {
  final evening = christmas.evening;
  if (evening == null) return null;
  if (!ref.watch(festiveMovesProvider)) {
    final isLit = ref.watch(_isTreeLitProvider);
    return () => (tree: isLit ? TreeGlow.lit : TreeGlow.dark, written: isLit ? 1 : 0, shown: 1);
  }
  final clock = ref.watch(briefClockProvider);
  return () => eveAt(clock(), evening);
}

/// The greeting of Christmas Eve. When that is a birthday, too, it takes turns with the one for the birthday.
({double written, double shown}) _takingTurns(Eve? eve, PartyDay? day, Party? party, Christmas christmas, DateTime now, {required bool moves}) {
  if (eve == null) return (written: 0, shown: 0);
  final turn = day?.christmasAt(now, christmas.evening!.lightsUp, ends: party?.ends, moves: moves) ?? (written: 1.0, shown: 1.0);
  return (written: math.min(eve.written, turn.written), shown: eve.shown * turn.shown);
}

class _InTheRoom extends ConsumerWidget {
  final List<Widget> Function(FestiveRoom room) layers;

  const _InTheRoom({required this.layers});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(configStreamProvider).value;
    final needs = ref.watch(roomNeedsProvider);
    if (config == null || needs == null) return const SizedBox.shrink();
    return LayoutBuilder(
      builder: (context, constraints) => Stack(children: layers(FestiveRoom.of(gridFor(config, constraints.biggest), constraints.biggest, needs))),
    );
  }
}

typedef _FestivePaint = void Function(Canvas canvas, Size size, double seconds, double shown);

/// A picture that moves, or stands still when the settings say so. [takesTurns]: also a still one changes with the time.
class _Moving extends ConsumerWidget {
  final _FestivePaint paint;
  final bool takesTurns;

  const _Moving(this.paint, {this.takesTurns = false});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final clock = ref.watch(slowClockProvider);
    final moves = ref.watch(festiveMovesProvider);
    return RepaintBoundary(
      child: CustomPaint(
        size: Size.infinite,
        willChange: moves,
        painter: moves ? _FestivePainter(paint, ref.watch(_entranceProvider), clock.pace(festivePace)) : _StillPainter(paint, takesTurns ? clock.pace(stillPace) : null),
      ),
    );
  }
}

class _FestivePainter extends CustomPainter {
  final _FestivePaint picture;
  final Entrance entrance;
  final ValueListenable<double> clock;

  _FestivePainter(this.picture, this.entrance, this.clock) : super(repaint: clock);

  @override
  void paint(Canvas canvas, Size size) => picture(canvas, size, clock.value, entrance.shownAt(clock.value));

  @override
  bool shouldRepaint(_FestivePainter old) => old.picture != picture || old.entrance != entrance;
}

class _StillPainter extends CustomPainter {
  final _FestivePaint picture;

  _StillPainter(this.picture, Listenable? changes) : super(repaint: changes);

  @override
  void paint(Canvas canvas, Size size) => picture(canvas, size, stillMoment, 1);

  @override
  bool shouldRepaint(_StillPainter old) => old.picture != picture;
}
