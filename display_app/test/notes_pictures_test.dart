import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/services/ha_service.dart';

import 'support/display.dart';
import 'support/notes.dart';
import 'support/pictures.dart';

/// The notes on the mirror as pictures for people: SHOTS=<folder> flutter test test/notes_pictures_test.dart. Without it, nothing.
void main() {
  setUpAll(prepareDisplay);

  final evening = DateTime(2026, 3, 18, 17, 48);
  DateTime ago(int minutes) => evening.subtract(Duration(minutes: minutes));
  final end = evening.add(const Duration(hours: 1));
  const short = {'de': 'Bin in 20 Minuten zu Hause ♥', 'en': 'Home in 20 minutes ♥'};
  const long = {
    'de': 'Das Geburtstagspaket für Oma liegt bei den Nachbarn. Bitte vor sieben abholen, danach sind sie im Theater. Und die Katze hat Hunger! ☺',
    'en': 'The parcel for Grandma is at the neighbours. Please fetch it before seven, they are out tonight. And please feed the cat, she is hungry!',
  };
  const portrait = Size(1080, 1920), landscape = Size(1920, 1080);

  Future<void> hang(WidgetTester tester, Map<String, dynamic> config, List<Map<String, dynamic>> notes, {Size size = portrait, bool moves = false, DateTime? now}) async {
    await loadIcons();
    final backend = FakeBackend(card: cardOf(['19:00 Jonas: Elternabend / Abfahrt 18:40'], until: end))..notes = notes;
    await pumpMirror(tester, backend, config: config, size: size, clock: clockFrom(tester, now ?? evening), weather: weatherOf('partly_cloudy'), moves: moves, overrides: [haProvider.overrideWith((ref) => FamilyHome())]);
    await tester.pump(const Duration(seconds: 1));
  }

  final skip = pictureFolder == null;
  for (final locale in ['de', 'en']) {
    for (final (name, text) in [('short', short[locale]!), ('long', long[locale]!)]) {
      testMirror('$name $locale on a whole mirror', skip: skip, (tester) async {
        final config = familyMirror(portrait, locale: locale);
        (config['gridLayout']['modules'] as List)
          ..removeWhere((module) => module['type'] == 'calendar')
          ..add({'id': 'notes_1', 'type': 'notes', 'x': 0, 'y': 26, 'w': 24, 'h': 10, 'align': 'stretch', 'config': {}});
        await hang(tester, config, [noteOf('a', text, sent: ago(6), until: end)]);
        await savePicture(tester, 'mirror-$name-$locale');
      });
      for (final (w, h) in [(24, 10), (12, 10), (12, 6), (10, 6), (8, 4), (24, 4)]) {
        testMirror('$name $locale on $w x $h', skip: skip, (tester) async {
          await hang(tester, notesOnly(w, h, locale: locale), [noteOf('a', text, sent: ago(6), until: end)], size: portrait);
          await savePicture(tester, 'size-$w-$h-$name-$locale');
        });
      }
      testMirror('$name $locale on a wide mirror', skip: skip, (tester) async {
        await hang(tester, notesOnly(15, 7, isUpright: false, locale: locale), [noteOf('a', text, sent: ago(6), until: end)], size: landscape);
        await savePicture(tester, 'wide-$name-$locale');
      });
    }
  }
  testMirror('two', skip: skip, (tester) async {
    await hang(tester, notesOnly(24, 10), [noteOf('a', short['de']!, sent: ago(6), until: end), noteOf('b', 'Training ist um sechs aus, kann mich jemand abholen?', name: 'Ben', sent: ago(60 * 20), until: end)]);
    await savePicture(tester, 'two');
  });
  for (final align in ['start', 'end', 'center']) {
    testMirror(align, skip: skip, (tester) async {
      await hang(tester, notesOnly(16, 10, align: align), [noteOf('a', long['de']!, sent: ago(6), until: end)]);
      await savePicture(tester, 'align-$align');
    });
  }
  testMirror('two in a small place', skip: skip, (tester) async {
    await hang(tester, notesOnly(12, 6), [noteOf('a', short['de']!, sent: ago(6), until: end), noteOf('b', 'Training ist um sechs aus, kann mich jemand abholen?', name: 'Ben', sent: ago(6), until: end)]);
    await savePicture(tester, 'two-small');
  });
  testMirror('without a name, and before the mirror knows the time', skip: skip, (tester) async {
    await hang(tester, notesOnly(24, 10), [noteOf('a', 'Wer hat den Schlüssel? ☕ ★ ☀', name: '')]);
    await savePicture(tester, 'two-unsigned');
  });
  for (final locale in ['de', 'en']) {
    testMirror('the smallest wide place $locale', skip: skip, (tester) async {
      await hang(tester, notesOnly(8, 4, isUpright: false, locale: locale), [noteOf('a', long[locale]!, sent: ago(6), until: end)], size: landscape);
      await savePicture(tester, 'wide-small-$locale');
    });
  }

  Map<String, dynamic> evenings({required bool isNight}) {
    final config = familyMirror(portrait);
    final modules = config['gridLayout']['modules'] as List, calendar = modules.removeLast();
    modules.add({
      'id': 'turns', 'type': 'module_rotator', 'x': 0, 'y': 26, 'w': 24, 'h': 14, //
      'config': {'rotationSeconds': 30, 'animation': 'swipe', 'modules': [{...calendar, 'id': 'calendar_1'}, {'id': 'notes_1', 'type': 'notes', 'config': {}}]},
    });
    return {...config, 'scenes': {'enabled': true, 'starts': {'morning': '05:00', 'day': '11:00', 'night': isNight ? '17:30' : '21:30'}, 'nightLight': 50}};
  }

  for (final isNight in [false, true]) {
    testMirror('it takes turns with the calendar, ${isNight ? 'at night' : 'by day'}', skip: skip, (tester) async {
      await hang(tester, evenings(isNight: isNight), [noteOf('a', short['de']!, sent: ago(6), until: end)]);
      await savePicture(tester, isNight ? 'slides-night' : 'slides-day');
    });
  }
  testMirror('writing', skip: skip, (tester) async {
    await loadIcons();
    final backend = FakeBackend(card: {'lines': []});
    await pumpMirror(tester, backend, config: notesOnly(24, 10), size: portrait, clock: clockFrom(tester, evening));
    backend.putNotes([noteOf('a', long['de']!, sent: evening, until: end, writesItself: true)]);
    await tester.pump(const Duration(milliseconds: 100));
    for (var picture = 0; picture < 6; picture++) {
      await passTime(tester, const Duration(milliseconds: 550));
      await savePicture(tester, 'writing-$picture');
    }
  });
}
