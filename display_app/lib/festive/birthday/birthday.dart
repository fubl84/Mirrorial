/// Birthdays on the mirror: in the three days before one, guests bring presents to the clock. On the day itself every module
/// wears something and the name is written in gold. On all other days there is no layer, no timer and no picture.
library;

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../layout/layout_helpers.dart';
import '../../services/config_service.dart';
import '../../services/context_service.dart';
import '../../services/day_scene.dart';
import '../../services/display_preferences.dart';
import '../../services/slow_clock.dart';
import '../entrance.dart';
import '../festive.dart';
import '../room.dart';
import '../words.dart';
import 'birthdays.dart';
import 'countdown.dart';
import 'line.dart';
import 'party_day.dart';
import 'party_table.dart';

/// Pictures a second while nobody is there. A glint on a bow needs no more, and the weather moves at the same pace.
const quietPace = 5.0;

/// What of birthdays is on the mirror. Null when none is near.
final partyProvider = Provider.autoDispose<Party?>((ref) {
  final settings = ref.watch(configStreamProvider.select((config) => config.hasValue ? birthdaySettings(config.value) : null));
  if (settings == null || !settings.isEnabled && settings.tryOut == null) return null;
  // With each answer, once a minute, it also looks at the clock again (see christmasProvider).
  final birthdays = ref.watch(contextSnapshotProvider).value?.birthdays ?? const [];
  final now = ref.watch(briefClockProvider)();
  final next = settings.nextLook(now, birthdays);
  if (next != null) {
    final timer = Timer(next.difference(now), ref.invalidateSelf);
    ref.onDispose(timer.cancel);
  }
  return settings.at(now, birthdays);
});

/// The guest who is there now. Null most of the time, and always when nothing moves: then the presents come by themselves.
final visitProvider = Provider.autoDispose<Visit?>((ref) {
  if (!ref.watch(festiveMovesProvider)) return null;
  final countdown = ref.watch(partyProvider.select((party) => party?.countdown));
  if (countdown == null) return null;
  ref.watch(contextSnapshotProvider);
  final now = ref.watch(briefClockProvider)();
  final visit = countdown.visitAt(now);
  if (visit == null) return null;
  final isThere = !now.isBefore(visit.from);
  final timer = Timer((isThere ? visit.from.add(Countdown.visitTime) : visit.from).difference(now), ref.invalidateSelf);
  ref.onDispose(timer.cancel);
  return isThere ? visit : null;
});

/// Whether the clock has no room for presents, or there is no clock. It is measured, and stays so until the layout changes:
/// a clock that got lower because of it may show its words in another way.
final clockIsFullProvider = StateProvider.autoDispose<bool>((ref) {
  ref.watch(moduleConfigProvider);
  ref.watch(christmasProvider.select((christmas) => christmas == null));
  return false;
});

final partyTableProvider = Provider.autoDispose<PartyTable>((ref) {
  final table = PartyTable();
  ref.onDispose(table.dispose);
  return table;
});

/// The decorations and the greeting. Nothing of them is drawn or kept on the days before.
final partyDayProvider = Provider.autoDispose<PartyDay>((ref) {
  final day = PartyDay();
  ref.onDispose(day.dispose);
  return day;
});

final _entranceProvider = Provider.autoDispose((ref) {
  ref.watch(partyTableProvider);
  return Entrance();
});

/// The party, in front of the modules.
class BirthdayLayer extends ConsumerWidget {
  const BirthdayLayer({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final party = ref.watch(partyProvider);
    final config = ref.watch(configStreamProvider).value;
    if (party == null || config == null) return const SizedBox.shrink();
    final needs = ref.watch(roomNeedsProvider);
    final christmas = ref.watch(christmasProvider);
    final isDay = party.today.isNotEmpty, moves = ref.watch(festiveMovesProvider);
    final theme = Theme.of(context).textTheme;
    final locale = resolveDisplayLocale(config);
    return Positioned.fill(
      child: IgnorePointer(
        child: LayoutBuilder(
          builder: (context, constraints) => RepaintBoundary(
            child: CustomPaint(
              size: Size.infinite,
              willChange: moves,
              painter: _TablePainter(
                table: ref.watch(partyTableProvider),
                entrance: ref.watch(_entranceProvider),
                moves: moves,
                clock: ref.watch(slowClockProvider).pace(!moves
                    ? stillPace
                    : ref.watch(visitProvider) == null && !isDay
                        ? quietPace
                        : festivePace),
                time: ref.watch(briefClockProvider),
                room: _roomIn(config, constraints.biggest, needs),
                day: !isDay || needs == null
                    ? null
                    : (
                        paints: ref.watch(partyDayProvider),
                        room: _dayRoomIn(config, constraints.biggest, needs, scene: ref.watch(daySceneProvider), isBriefEmpty: ref.watch(visibleBriefProvider.select((card) => card.isEmpty)), christmas: christmas?.evening == null ? null : translateDisplayLabel('merry_christmas', locale)),
                        party: party,
                        locale: locale,
                        christmasFrom: christmas?.evening?.lightsUp,
                        isSnowing: christmas != null,
                      ),
                words: ref.watch(wordPlacesProvider),
                // The greeting names those of today, so the line may look ahead. On a shelf it would only say the same again.
                line: party.coming.isNotEmpty
                    ? lineOf(party.coming, party.days, locale)
                    : needs?.shelf ?? false
                        ? null
                        : lineOf([for (final person in party.today) person.name], 0, locale),
                styles: (
                  whose: theme.bodyLarge!.copyWith(fontSize: 24, fontWeight: FontWeight.w500, height: 1.15),
                  when: theme.titleLarge!.copyWith(fontSize: 24, height: 1.15),
                ),
                countdown: party.countdown,
                visit: ref.watch(visitProvider),
                onFull: () => ref.read(clockIsFullProvider.notifier).state = true,
              ),
            ),
          ),
        ),
      ),
    );
  }

  static TableRoom _roomIn(Map<String, dynamic> config, Size size, RoomNeeds? needs) {
    final grid = gridFor(config, size);
    final room = needs == null ? null : FestiveRoom.of(grid, size, needs);
    final places = room?.modules ?? gridPlaces(grid, size);
    final clock = (grid['modules'] as List).indexWhere((module) => module['type'] == 'clock');
    return (mirror: size, clock: clock < 0 ? null : places[clock], top: (room?.lights?.bottom ?? 0) + 2, shelf: room?.shelf);
  }
}

/// The mirror on the day, with the greeting of [christmas] when it is Christmas Eve, but without the places of the presents: they
/// are measured when it is painted. A module that has nothing to say is not to be seen, and wears nothing.
DayRoom _dayRoomIn(Map<String, dynamic> config, Size size, RoomNeeds needs, {required DayScene? scene, required bool isBriefEmpty, required String? christmas}) {
  final grid = gridFor(config, size), room = FestiveRoom.of(grid, size, needs);
  final modules = [
    for (final (i, module) in (grid['modules'] as List).cast<Map<String, dynamic>>().indexed)
      if (seenNow(module, scene: scene, isBriefEmpty: isBriefEmpty) case {'type': final String type, 'config': final Map config}) (type: type, place: room.modules[i], config: config),
  ];
  return DayRoom(
    mirror: size,
    modules: [for (final (:type, :place, config: _) in modules) if (type != 'clock' || needs.shelf) (type: type, place: place)],
    turning: [
      for (final (:type, :place, :config) in modules)
        if (type == 'module_rotator' && (config['modules'] as List).length > 1)
          (
            content: place.deflate(modulePadding),
            round: ((config['modules'] as List).length * (config['rotationSeconds'] as int) + 3).toDouble(),
            slides: config['animation'] == 'swipe' ? 0.12 * place.width : 0.0,
            grows: config['animation'] == 'lift' ? 0.96 : 1.0,
          ),
    ],
    greeting: room.greetingRoom!,
    taken: [for (final place in [room.scene, room.lights, room.shelf]) if (place != null) place],
    christmas: christmas == null ? null : (place: room.greeting!, text: christmas),
  );
}

typedef _Day = ({PartyDay paints, DayRoom room, Party party, String locale, DateTime? christmasFrom, bool isSnowing});

class _TablePainter extends CustomPainter {
  final PartyTable table;
  final Entrance entrance;
  final bool moves;
  final ValueListenable<double> clock;
  final DateTime Function() time;
  final TableRoom room;
  final _Day? day;
  final WordPlaces words;
  final Line? line;
  final LineStyles styles;
  final Countdown countdown;
  final Visit? visit;
  final VoidCallback onFull;

  _TablePainter({
    required this.table,
    required this.entrance,
    required this.moves,
    required this.clock,
    required this.time,
    required this.room,
    required this.day,
    required this.words,
    required this.line,
    required this.styles,
    required this.countdown,
    required this.visit,
    required this.onFull,
  }) : super(repaint: clock);

  @override
  void paint(Canvas canvas, Size size) {
    final seconds = clock.value, now = time(), shown = moves ? entrance.shownAt(seconds) : 1.0, still = moves ? null : stillMoment;
    table.paint(canvas, room, seconds, still: still, now: now, words: words, line: line, styles: styles, countdown: countdown, visit: visit, shown: shown);
    if (day case (:final paints, room: final dayRoom, :final party, :final locale, :final christmasFrom, :final isSnowing)?) {
      paints.paint(canvas, dayRoom, seconds,
          still: still, now: now, words: words, today: party.today, locale: locale, font: styles.when.fontFamily, presents: table.rooms, ends: party.ends, christmasFrom: christmasFrom, isSnowing: isSnowing, shown: shown);
    }
    // The modules make room in the next picture. Nothing is to be seen until then.
    if (room.shelf == null && table.hasRoom == false) WidgetsBinding.instance.addPostFrameCallback((_) => onFull());
  }

  @override
  bool shouldRepaint(_TablePainter old) =>
      old.table != table || old.entrance != entrance || old.moves != moves || old.clock != clock || old.room != room || old.day != day || old.line != line || old.styles != styles || old.countdown != countdown || old.visit != visit;
}
