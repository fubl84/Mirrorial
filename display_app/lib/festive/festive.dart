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

/// The room that the festive days need. Null when the modules stand as ever.
final roomNeedsProvider = Provider.autoDispose<RoomNeeds?>((ref) {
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
    final now = ref.watch(briefClockProvider), eve = _eveOf(christmas, now);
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
          Positioned.fill(
            child: _Moving((canvas, size, seconds, shown) {
              final written = _takingTurns(eve?.call(), day, party, christmas, now()).written;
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
    final now = ref.watch(briefClockProvider), eve = _eveOf(christmas, now);
    final party = ref.watch(partyProvider), day = party == null || party.today.isEmpty ? null : ref.watch(partyDayProvider);
    final greeting = translateDisplayLabel('merry_christmas', resolveDisplayLocale(ref.watch(configStreamProvider).value));
    return _InTheRoom(
      layers: (room) => [
        if (room.greeting case final place? when eve != null)
          Positioned.fromRect(
            rect: place,
            child: _Moving((canvas, size, seconds, shown) {
              final (:written, shown: visible) = _takingTurns(eve(), day, party, christmas, now());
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
/// it is not Christmas Eve.
Eve Function()? _eveOf(Christmas christmas, DateTime Function() clock) => switch (christmas.evening) {
      null => null,
      final evening => () => eveAt(clock(), evening),
    };

/// The greeting of Christmas Eve. When that is a birthday, too, it takes turns with the one for the birthday.
({double written, double shown}) _takingTurns(Eve? eve, PartyDay? day, Party? party, Christmas christmas, DateTime now) {
  if (eve == null) return (written: 0, shown: 0);
  final turn = day?.christmasAt(now, christmas.evening!.lightsUp, ends: party?.ends) ?? (written: 1.0, shown: 1.0);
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
  final Entrance entrance;
  final ValueListenable<double> clock;

  _FestivePainter(this.picture, this.entrance, this.clock) : super(repaint: clock);

  @override
  void paint(Canvas canvas, Size size) => picture(canvas, size, clock.value, entrance.shownAt(clock.value));

  @override
  bool shouldRepaint(_FestivePainter old) => old.picture != picture || old.entrance != entrance;
}
