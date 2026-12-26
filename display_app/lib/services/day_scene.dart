/// The times of day: in the morning the mirror shows what the morning needs, by day everything, and at night it is dark and still.
library;

import 'dart:async';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../festive/birthday/birthday.dart';
import '../festive/festive.dart';
import '../festive/season.dart';
import 'config_service.dart';
import 'context_service.dart';

/// A time of day. In the settings it has the same name.
enum DayScene { morning, day, night }

/// How long the button on the page shows one of them.
const heldTime = Duration(hours: 1);

/// The times of config.json, as `config.scenes`. The starts are minutes after midnight, and [light] is what the night leaves of it.
///
/// [held]: one of them is shown for a while. Without an end it is held, as in the picture on the page.
typedef DayTimes = ({
  int morning,
  int day,
  int night,
  double light,
  ({DayScene scene, DateTime? until})? held,
  DateTime? triedOutUntil, // the celebrations
});

/// Null when they are switched off. What cannot be read, for example from an edit by hand, is as in backend/src/settings/sections.js.
DayTimes? dayTimesOf(Map<String, dynamic>? config) {
  final scenes = config?['scenes'];
  if (scenes is! Map || scenes['enabled'] != true) return null;
  final starts = scenes['starts'], now = scenes['now'];
  int start(String name, int usual) => switch (RegExp(r'^(\d\d):(\d\d)$').firstMatch('${starts is Map ? starts[name] : ''}')) {
        final time? => int.parse(time[1]!) * 60 + int.parse(time[2]!),
        null => usual,
      };
  final scene = now is Map ? DayScene.values.asNameMap()[now['scene']] : null, until = scene == null ? null : (now as Map)['until'];
  return (
    morning: start('morning', 5 * 60),
    day: start('day', 11 * 60),
    night: start('night', 21 * 60 + 30),
    light: switch (scenes['nightLight']) { final num percent => percent.clamp(30, 100) / 100, _ => 0.5 },
    held: scene == null ? null : (scene: scene, until: until == null ? null : DateTime.tryParse('$until') ?? DateTime(0)),
    triedOutUntil: movementOf(config).tryOut?.until,
  );
}

extension DaySceneAt on DayTimes {
  /// The first line that fits counts.
  DayScene at(DateTime now, {required bool isClockSure, required bool isCelebrated}) {
    final wall = now.toLocal(), begun = _begunLast(wall.hour * 60 + wall.minute);
    final wanted = _isHeldAt(now) ? held!.scene : null;
    if ((wanted ?? begun) == DayScene.night && isTriedOutAt(now, triedOutUntil)) return DayScene.day;
    if (wanted != null) return wanted;
    if (!isClockSure) return DayScene.day;
    if (begun == DayScene.night && wall.hour >= 12 && isCelebrated) return DayScene.day;
    return begun;
  }

  /// No end is stored, so there can be no gap. When two begin at the same time the first of them counts.
  DayScene _begunLast(int minute) {
    int since(int start) => (minute - start) % (24 * 60);
    if (since(morning) <= since(day) && since(morning) <= since(night)) return DayScene.morning;
    return since(day) <= since(night) ? DayScene.day : DayScene.night;
  }

  bool _isHeldAt(DateTime now) => switch (held) {
        null => false,
        (scene: _, until: null) => true,
        // One that is further away than it can be was asked for before the clock of the board was set back.
        (scene: _, :final until?) => until.isAfter(now) && until.difference(now) <= heldTime,
      };
}

/// Whether the time is right. A Pi has no clock of its own: it starts with the time at which it was switched off, and that would be
/// night. systemd writes this file as soon as the time has come from the internet.
final clockIsSureProvider = Provider<bool Function()>((ref) {
  const folder = '/run/systemd/timesync';
  return () => !Directory(folder).existsSync() || File('$folder/synchronized').existsSync();
});

/// The time of day that is on the mirror. Null when they are switched off: then everything is seen, and nothing here runs.
final daySceneProvider = NotifierProvider.autoDispose<_Now, DayScene?>(_Now.new);

class _Now extends AutoDisposeNotifier<DayScene?> {
  @override
  DayScene? build() {
    final times = ref.watch(configStreamProvider.select((config) => dayTimesOf(config.valueOrNull)));
    if (times == null) return null;
    final isCelebrated = ref.watch(christmasProvider.select((christmas) => christmas != null)) || ref.watch(partyProvider.select((party) => party?.today.isNotEmpty ?? false));
    final clock = ref.watch(briefClockProvider), isClockSure = ref.watch(clockIsSureProvider);
    DayScene look() => times.at(clock(), isClockSure: isClockSure(), isCelebrated: isCelebrated);
    // The clock of the board can jump at any time. Setting even the same state again would draw a picture.
    final timer = Timer.periodic(const Duration(seconds: 10), (_) {
      final now = look();
      if (now != state) state = now;
    });
    ref.onDispose(timer.cancel);
    return look();
  }
}
