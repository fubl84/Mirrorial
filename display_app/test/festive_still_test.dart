import 'dart:async';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/birthday/birthday.dart';
import 'package:mirrorial_display/festive/birthday/decoration.dart';
import 'package:mirrorial_display/festive/festive.dart';
import 'package:mirrorial_display/festive/season.dart';
import 'package:mirrorial_display/services/config_service.dart';
import 'package:mirrorial_display/services/context_service.dart';
import 'package:mirrorial_display/services/slow_clock.dart';

import 'support/birthday.dart';
import 'support/display.dart';
import 'support/layouts.dart';
import 'support/look.dart';

/// The festive days without animations, as they are on a new mirror: one picture that changes only when there is something new.
void main() {
  setUpAll(prepareDisplay);

  final clockAlone = mirrorOf(4, 8, [('clock', 0, 0, 4, 1)]);

  Future<List<int>> glass(WidgetTester tester) async {
    final image = pictureOfGlass(tester);
    final bytes = (await tester.runAsync(() => image.toByteData()))!;
    image.dispose();
    return bytes.buffer.asUint8List();
  }

  Future<List<int>> party(WidgetTester tester) async {
    final layer = find.descendant(of: find.byType(BirthdayLayer), matching: find.byType(RepaintBoundary)).first;
    final image = tester.renderObject<RenderRepaintBoundary>(layer).toImageSync();
    final bytes = (await tester.runAsync(() => image.toByteData()))!;
    image.dispose();
    return bytes.buffer.asUint8List();
  }

  Map<String, dynamic> tryOut(String mode, DateTime start, {bool? animations}) =>
      {'mode': mode, 'until': start.add(tryOutTime).toUtc().toIso8601String(), if (animations != null) 'animations': animations};

  for (final look in LookName.values) {
    testMirror('Christmas is all there at once in the look ${look.name}, and then no picture comes any more', (tester) async {
      final config = {...clockAlone, 'festive': {'christmas': {'look': look.name}}};
      await pumpMirror(tester, FakeBackend(), config: config, size: portrait, clock: clockFrom(tester, DateTime(2026, 12, 25, 15, 0, 5)), moves: false);
      final first = await glass(tester);
      var bright = 0;
      for (var i = 4 * 1080 * 1700; i < first.length; i += 4) {
        if (first[i] > 60) bright += 1;
      }
      expect(bright, greaterThan(2000), reason: 'the landscape is lit');
      expect(containerOf(tester).read(slowClockProvider).isRunning, isFalse);
      expect(await countPictures(tester, const Duration(seconds: 40)), lessThan(5));
      expect(await glass(tester), first);
    });
  }

  testMirror('no snow falls, and the landscape and the lights are there', (tester) async {
    final look = PlainLook();
    await pumpMirror(tester, FakeBackend(), config: hallMirror(), size: portrait, clock: clockFrom(tester, DateTime(2026, 12, 25, 15)), weather: weatherOf('cloudy'), overrides: [look.plugIn], moves: false);
    await watch(tester, const Duration(seconds: 10));
    expect(look.painted, 0);
    expect(look.tree!.isLit, isTrue);
  });

  testMirror('on Christmas Eve the tree is dark until six, then it is lit and the greeting is there', (tester) async {
    final look = PlainLook();
    await pumpMirror(tester, FakeBackend(), config: clockAlone, size: portrait, clock: clockFrom(tester, DateTime(2026, 12, 24, 17, 59, 40)), overrides: [look.plugIn], moves: false);
    await watch(tester, const Duration(seconds: 15));
    expect([look.tree!.isDark, look.greeting], [true, ('Frohe Weihnachten', 0.0)]);
    await watch(tester, const Duration(seconds: 6));
    expect([look.tree!.isLit, look.greeting], [true, ('Frohe Weihnachten', 1.0)]);
    expect(containerOf(tester).read(slowClockProvider).isRunning, isFalse);
  });

  testMirror('the presents come at their times, without a guest', (tester) async {
    await pumpMirror(tester, partyBackend(), config: clockAlone, size: portrait, clock: clockFrom(tester, DateTime(2027, 3, 12, 6, 59)), moves: false);
    await watch(tester, const Duration(seconds: 5));
    final before = await party(tester), pictures = <int>{};
    Set<int> differences(List<int> a, List<int> b) => {for (var i = 3; i < a.length; i += 4) if (a[i] != b[i]) i};
    for (var hour = 0; hour < 15; hour++) {
      for (var i = 0; i < 60; i++) {
        await tester.pump(const Duration(minutes: 1));
      }
      expect(containerOf(tester).read(visitProvider), isNull);
      final now = await party(tester);
      pictures.add(Object.hashAll(now));
      expect(differences(before, now).every((i) => now[i] > 0 || before[i] > 0), isTrue);
    }
    expect(pictures.length, inInclusiveRange(2, 8), reason: 'a few times something new stands there, and in between it is the same picture');
  });

  testMirror('without guests it draws one picture in two seconds', (tester) async {
    await pumpMirror(tester, partyBackend(), config: clockAlone, size: portrait, clock: clockFrom(tester, DateTime(2027, 3, 12, 10, 29, 30)), moves: false);
    await watch(tester, const Duration(seconds: 5));
    expect(await countPictures(tester, const Duration(seconds: 60)) / 60, lessThan(0.7), reason: 'also at half past ten');
  });

  testMirror('on the birthday the greeting and the decorations stand still, also at the full hour', (tester) async {
    await pumpMirror(tester, partyBackend(), config: mirrorOf(4, 8, [('clock', 0, 0, 4, 1), ('daily_brief', 0, 1, 4, 3)]), size: portrait, clock: clockFrom(tester, DateTime(2027, 3, 14, 10, 59, 40)), moves: false);
    await watch(tester, const Duration(seconds: 8));
    final day = containerOf(tester).read(partyDayProvider);
    expect(day.greeting, isNotEmpty);
    expect(day.worn.map((one) => one.kind), contains(Kind.cake));
    final first = await party(tester);
    for (var i = 0; i < 12; i++) {
      await watch(tester, const Duration(seconds: 3));
      expect(await party(tester), first, reason: '${3 * i + 3} seconds later');
    }
    expect(await countPictures(tester, const Duration(seconds: 60)) / 60, lessThan(0.7));
  });

  group('nothing of a birthday that stands still covers a word:', () {
    for (final MapEntry(key: name, value: (config, size)) in layouts.entries) {
      for (final (season, birthdays, start) in [
        ('', mia, DateTime(2027, 3, 14, 13, 59, 52)),
        (' on Christmas Eve', const [{'name': 'Mia', 'day': '2026-12-24', 'turning': 9}], DateTime(2026, 12, 24, 19, 10)),
      ]) {
        testMirror('$name$season', (tester) async {
          await pumpMirror(tester, partyBackend(birthdays), config: config, size: size, clock: clockFrom(tester, start), weather: weatherOf('cloudy'), moves: false);
          await watch(tester, const Duration(seconds: 7));
          for (var i = 0; i < 8; i++) {
            final picture = await drawn(tester);
            for (final (place, text) in linesOf(tester)) {
              expect(picture.within(place.deflate(0.5).intersect(Offset.zero & size)), isNull, reason: 'on "$text" at $place');
            }
            await watch(tester, const Duration(milliseconds: 6300));
          }
          expect(containerOf(tester).read(partyDayProvider).worn, isNotEmpty);
        });
      }
    }
  });

  testMirror('a birthday on Christmas Eve: one greeting is there after the other, never both', (tester) async {
    final look = PlainLook();
    await pumpMirror(tester, partyBackend(const [{'name': 'Mia', 'day': '2026-12-24', 'turning': 9}]),
        config: hallMirror(), size: portrait, clock: clockFrom(tester, DateTime(2026, 12, 24, 18, 0, 10)), weather: weatherOf('cloudy'), overrides: [look.plugIn], moves: false);
    await watch(tester, const Duration(seconds: 4));
    final day = containerOf(tester).read(partyDayProvider), seen = <(bool, bool)>[];
    for (var i = 0; i < 25; i++) {
      await watch(tester, const Duration(seconds: 4));
      seen.add((look.greeting!.$2 == 1, day.greeting.isNotEmpty));
    }
    expect(seen.toSet(), {(true, false), (false, true)});
  });

  testMirror('the switch works at once, both ways', (tester) async {
    final look = PlainLook(), settings = StreamController<Map<String, dynamic>>()..add(hallMirror());
    await pumpMirror(tester, FakeBackend(), config: hallMirror(), size: portrait, clock: clockFrom(tester, DateTime(2026, 12, 25, 15)), weather: weatherOf('cloudy'),
        overrides: [look.plugIn, configStreamProvider.overrideWith((ref) => settings.stream)]);
    Future<int> flakesWith(bool animations) async {
      settings.add(hallMirror(festive: {'animations': animations}));
      await watch(tester, const Duration(seconds: 1));
      look.painted = 0;
      await watch(tester, const Duration(seconds: 4));
      return look.painted;
    }

    await watch(tester, const Duration(seconds: 2));
    expect(look.painted, 0, reason: 'off, when nobody has said anything');
    expect(await flakesWith(true), greaterThan(30));
    expect(await flakesWith(false), 0);
    expect(look.made, 1);
  });

  testMirror('a try-out with animations moves for two minutes, then all stands still again', (tester) async {
    final look = PlainLook(), start = DateTime(2026, 12, 25, 12);
    await pumpMirror(tester, FakeBackend(), config: hallMirror(festive: {'tryOut': tryOut('christmas', start, animations: true)}), size: portrait, clock: clockFrom(tester, start), weather: weatherOf('cloudy'), overrides: [look.plugIn], moves: false);
    await watch(tester, const Duration(seconds: 10));
    expect(look.painted, greaterThan(60));
    await watch(tester, const Duration(seconds: 112));
    look.painted = 0;
    await watch(tester, const Duration(seconds: 10));
    expect(look.painted, 0);
    expect(look.disposed, 0, reason: 'it is still Christmas');
  });

  testMirror('no picture stays behind', (tester) async {
    final kept = <ui.Image>{};
    ui.Image.onCreate = kept.add;
    ui.Image.onDispose = kept.remove;
    addTearDown(() => ui.Image.onCreate = ui.Image.onDispose = null);
    var now = clockFrom(tester, DateTime(2026, 12, 24, 17, 59, 50));
    await pumpMirror(tester, partyBackend(const [{'name': 'Mia', 'day': '2026-12-26', 'turning': 9}]), config: hallMirror(), size: portrait, clock: () => now(), weather: weatherOf('cloudy'), moves: false);
    await watch(tester, const Duration(seconds: 30));
    expect(kept, isNotEmpty);
    now = clockFrom(tester, DateTime(2026, 12, 28, 0, 0, 1));
    containerOf(tester).invalidate(contextSnapshotProvider);
    await watch(tester, const Duration(minutes: 1, seconds: 5));
    expect(kept, isEmpty);
    expect(tester.getSize(find.byType(FestiveBackground)), Size.zero);
  });
}
