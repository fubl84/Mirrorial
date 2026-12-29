import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/models/note.dart';
import 'package:mirrorial_display/services/config_service.dart';
import 'package:mirrorial_display/services/day_scene.dart';
import 'package:mirrorial_display/widgets/handwriting.dart';
import 'package:mirrorial_display/widgets/modules/clock_module.dart';
import 'package:mirrorial_display/widgets/modules/notes_module.dart';

import 'support/display.dart';
import 'support/notes.dart';

const portrait = Size(1080, 1920);

void main() {
  setUpAll(prepareDisplay);

  final evening = DateTime(2026, 3, 18, 17, 48);
  final later = evening.add(const Duration(hours: 1));
  final hello = noteOf('hello', 'Bin in 20 Minuten zu Hause ♥', sent: DateTime(2026, 3, 18, 17, 42), until: later);
  final training = noteOf('training', 'Training ist um sechs aus, kann mich jemand abholen?', name: 'Ben', sent: DateTime(2026, 3, 18, 17, 10), until: later);
  final yesterday = noteOf('yesterday', 'Kuchen ist im Kühlschrank', name: 'Mia', sent: DateTime(2026, 3, 17, 22, 51), until: later);
  Map<String, dynamic> writing(Map<String, dynamic> note) => {...note, 'writesItself': true};

  Future<FakeBackend> hang(WidgetTester tester, List<Map<String, dynamic>> notes, {Map<String, dynamic>? config, bool moves = true, DateTime? now, bool isClockSure = true}) async {
    final backend = FakeBackend(card: {'lines': []})..notes = notes;
    await pumpMirror(tester, backend,
        config: config ?? notesOnly(24, 10), size: portrait, clock: clockFrom(tester, now ?? evening), moves: moves, overrides: [clockIsSureProvider.overrideWithValue(() => isClockSure)]);
    return backend;
  }

  Future<void> put(WidgetTester tester, FakeBackend backend, List<Map<String, dynamic>> notes) async {
    await tester.pump(const Duration(milliseconds: 1100)); // the display has asked again
    backend.putNotes(notes);
    await tester.pump(const Duration(milliseconds: 1));
    await tester.pump(const Duration(milliseconds: 1));
  }

  double shownPart(WidgetTester tester) => tester.widget<AnimatedOpacity>(find.ancestor(of: find.byType(NotesModule), matching: find.byType(AnimatedOpacity)).first).opacity;

  test('the examples of the contract', () {
    final examples = jsonDecode(File('../backend/test/fixtures/contract/notes.json').readAsStringSync()) as List;
    final answer = examples.firstWhere((example) => example['request']['path'] == '/api/display/notes')['answer'];
    final note = notesFrom(answer['notes']).single;
    expect((note.id, note.text, note.name, note.color, note.writesItself), ('note_4f1c09ab', 'Bin in 20 Minuten zu Hause ♥', 'Leni', const Color(0xFFF79CC6), true));
    expect((note.sent, note.until), (DateTime.utc(2026, 3, 18, 6, 2), DateTime.utc(2026, 3, 18, 6, 32)));
  });

  test('an odd answer stops nothing', () {
    expect(notesFrom(null), isEmpty);
    expect(notesFrom([7, {'id': 'a'}, {'id': 'b', 'text': 'x', 'color': 'red', 'sent': 'bald'}]).map((note) => (note.id, note.name, note.color, note.sent)), [('b', '', Note.plain, null)]);
  });

  testMirror('a note stands there with its name and its time', (tester) async {
    await hang(tester, [hello]);
    expect(readNotes(tester), [['Bin in 20 Minuten zu Hause ♥', 'Lena 17:42']]);
    expect(areWritten(tester), true);
  });

  testMirror('in English, with twelve hours, and from yesterday', (tester) async {
    await hang(tester, [yesterday], config: notesOnly(24, 10, locale: 'en', timeFormat: '12h'));
    expect(readNotes(tester).single.last, 'Mia Yesterday 10:51 PM');
  });

  testMirror('over midnight the time becomes that of yesterday', (tester) async {
    await hang(tester, [noteOf('a', 'Gute Nacht', sent: DateTime(2026, 3, 18, 23, 59), until: DateTime(2026, 3, 19, 20))], now: DateTime(2026, 3, 18, 23, 59, 30));
    expect(readNotes(tester).single.last, 'Lena 23:59');
    await tester.pump(const Duration(seconds: 31));
    await tester.pump();
    expect(readNotes(tester).single.last, 'Lena Gestern 23:59');
  });

  testMirror('without a name there is only the time, and without both nothing', (tester) async {
    final backend = await hang(tester, [noteOf('a', 'Hallo', name: '', sent: DateTime(2026, 3, 18, 17, 42))]);
    expect(readNotes(tester), [['Hallo', '17:42']]);
    await put(tester, backend, [noteOf('b', 'Hallo', name: '')]);
    expect(readNotes(tester), [['Hallo']]);
  });

  testMirror('without a note nothing is to be seen, and nobody asks when there is no place for one', (tester) async {
    await hang(tester, []);
    expect(shownPart(tester), 0);
    expect(find.byType(Handwriting), findsNothing);
    await takeDown(tester);

    final other = notesOnly(24, 10);
    other['gridLayout']['modules'][0]['type'] = 'clock';
    final backend = await hang(tester, [hello], config: other);
    expect(backend.noteQuestions, 0);
  });

  testMirror('a new note is there at once, and one that is taken away goes at once', (tester) async {
    final backend = await hang(tester, []);
    await tester.pump(const Duration(seconds: 20));
    await put(tester, backend, [hello]);
    expect((shownPart(tester), readNotes(tester).length), (1, 1));
    await tester.pump(const Duration(seconds: 20));
    await put(tester, backend, []);
    expect(shownPart(tester), 0);
    expect(backend.noteQuestions, lessThanOrEqualTo(4), reason: 'the backend answers when there is something new');
  });

  testMirror('a note goes at its end, also when the backend is away', (tester) async {
    final backend = await hang(tester, [noteOf('a', 'Bald', sent: evening, until: evening.add(const Duration(minutes: 5)))]);
    backend.areNotesAway = true;
    backend.putNotes(backend.notes);
    await tester.pump(const Duration(minutes: 4, seconds: 58));
    expect(shownPart(tester), 1);
    await tester.pump(const Duration(seconds: 3));
    await tester.pump();
    expect(shownPart(tester), 0);
  });

  testMirror('a clock that may be wrong takes nothing away', (tester) async {
    await hang(tester, [noteOf('a', 'Neu', sent: evening, until: evening.subtract(const Duration(days: 300)))], isClockSure: false);
    expect(readNotes(tester), hasLength(1));
  });

  group('writing itself', () {
    testMirror('it writes itself once, in at most three seconds, and then nothing is drawn', (tester) async {
      final backend = await hang(tester, []);
      await tester.pump(const Duration(seconds: 5));
      final long = noteOf('a', 'Das Geburtstagspaket für Oma liegt bei den Nachbarn. Bitte vor sieben abholen, danach sind sie im Theater. Und die Katze hat Hunger! Danke', sent: evening, until: later);
      await put(tester, backend, [writing(long)]);
      expect(penOf(tester), 0);
      await countPictures(tester, const Duration(milliseconds: 1500));
      expect(penOf(tester), inInclusiveRange(0.4, 0.6));
      await countPictures(tester, const Duration(milliseconds: 1600));
      expect(areWritten(tester), true);
      // The one is the minute at which the display asks for the card. The clock needs it anyway.
      expect(await countPictures(tester, const Duration(seconds: 60)), lessThanOrEqualTo(1));
      expect(backend.shownNotes, {'a'});
    });

    testMirror('a short one is written faster', (tester) async {
      final backend = await hang(tester, []);
      await put(tester, backend, [writing(noteOf('a', 'Hallo', sent: evening, until: later))]);
      await countPictures(tester, const Duration(milliseconds: 1300));
      expect(areWritten(tester), true);
    });

    testMirror('a display that starts again does not write it again', (tester) async {
      final backend = await hang(tester, [writing(hello)]);
      await tester.pump(const Duration(seconds: 4));
      expect(backend.shownNotes, {'hello'});
      await takeDown(tester);
      final shown = backend.shownNotes;
      final again = await hang(tester, [writing(hello)]);
      again.shownNotes.addAll(shown);
      await takeDown(tester);

      final third = FakeBackend(card: {'lines': []})..notes = [writing(hello)];
      third.shownNotes.add('hello');
      await pumpMirror(tester, third, config: notesOnly(24, 10), size: portrait, clock: clockFrom(tester, evening));
      expect(areWritten(tester), true);
    });

    testMirror('with the animations switched off it stands there at once, and stays so when they are switched on', (tester) async {
      final backend = await hang(tester, [], moves: false);
      await put(tester, backend, [writing(hello)]);
      expect((areWritten(tester), readNotes(tester).length), (true, 1));
      expect(backend.shownNotes, {'hello'}, reason: 'so it is not written at the next start');
    });

    testMirror('when the backend does not answer it stands there without writing', (tester) async {
      final backend = await hang(tester, []);
      await tester.pump(const Duration(seconds: 2));
      backend.putNotes([writing(hello)]);
      await tester.pump(const Duration(milliseconds: 1));
      backend.areNotesAway = true;
      await tester.pump(const Duration(milliseconds: 1));
      await tester.pump(const Duration(seconds: 3));
      expect((areWritten(tester), readNotes(tester).length), (true, 1));
    });

    testMirror('the next one takes the pen', (tester) async {
      final backend = await hang(tester, []);
      await put(tester, backend, [writing(training)]);
      await countPictures(tester, const Duration(milliseconds: 200));
      await put(tester, backend, [writing(hello), writing(training)]);
      final notes = tester.widgetList<Handwriting>(find.byType(Handwriting)).toList();
      expect(notes.map((note) => (note.layout.note.id, note.pen == null)), [('hello', false), ('training', true)]);
      await countPictures(tester, const Duration(seconds: 3));
      expect(areWritten(tester), true);
    });
  });

  group('several', () {
    testMirror('the newest is large, the one before it small and dim', (tester) async {
      await hang(tester, [hello, training]);
      final [first, second] = tester.widgetList<Handwriting>(find.byType(Handwriting)).toList();
      expect((first.layout.note.id, second.layout.note.id), ('hello', 'training'));
      expect(first.layout.fontSize, greaterThan(1.5 * second.layout.fontSize));
      expect((first.layout.size.light, second.layout.size.light), (1.0, 0.74));
    });

    testMirror('more take turns in the small place, with one picture for each', (tester) async {
      await hang(tester, [hello, training, yesterday]);
      List<String> small() => readNotes(tester)[1];
      expect(small().last, 'Ben 17:10');
      final pictures = await countPictures(tester, const Duration(seconds: 60));
      expect(pictures, inInclusiveRange(5, 6));
      expect(small().last, 'Mia Gestern 22:51');
      expect(readNotes(tester).first.last, 'Lena 17:42');
    });

    testMirror('where two have no room they take turns, and a new one is seen at once', (tester) async {
      final backend = await hang(tester, [hello, training], config: notesOnly(12, 6));
      expect(readNotes(tester).map((note) => note.last), ['Lena 17:42']);
      await countPictures(tester, const Duration(seconds: 12));
      expect(readNotes(tester).map((note) => note.last), ['Ben 17:10']);
      await put(tester, backend, [yesterday, hello, training]);
      expect(readNotes(tester).map((note) => note.last), ['Mia Gestern 22:51']);
    });
  });

  group('at night', () {
    Map<String, dynamic> night(Map<String, dynamic> config) => {...config, 'scenes': {'enabled': true, 'starts': {'morning': '05:00', 'day': '11:00', 'night': '21:30'}, 'nightLight': 50}};
    final late = DateTime(2026, 3, 18, 23);

    testMirror('it is there at once and without a movement', (tester) async {
      final backend = await hang(tester, [], config: night(notesOnly(24, 10)), now: late);
      await tester.pump(const Duration(seconds: 2));
      expect(find.byType(NotesModule), findsNothing);
      backend.putNotes([writing(noteOf('a', 'Gute Nacht', sent: late, until: late.add(const Duration(hours: 2))))]);
      final pictures = await countPictures(tester, const Duration(seconds: 5));
      expect(areWritten(tester), true);
      expect(pictures, lessThanOrEqualTo(3));
      expect(tester.widgetList<Opacity>(find.ancestor(of: find.byType(NotesModule), matching: find.byType(Opacity))).every((each) => each.opacity == 1), true);
    });

    testMirror('several do not take turns', (tester) async {
      await hang(tester, [hello, training, yesterday].map((note) => {...note, 'until': late.add(const Duration(hours: 2)).toUtc().toIso8601String()}).toList(), config: night(notesOnly(24, 10)), now: late);
      await tester.pump(const Duration(seconds: 2));
      expect(await countPictures(tester, const Duration(seconds: 55)), 0);
    });

    testMirror('a pen that is still writing when the night begins does not stop half way', (tester) async {
      final almost = DateTime(2026, 3, 18, 21, 29, 59);
      final backend = await hang(tester, [], config: night(notesOnly(24, 10)), now: almost.subtract(const Duration(milliseconds: 9500)));
      await tester.pump(const Duration(seconds: 8));
      await put(tester, backend, [writing(noteOf('a', 'Das ist eine lange Nachricht, die noch geschrieben wird, wenn die Nacht beginnt, und zwar mitten in diesem Satz hier', sent: almost, until: late))]);
      await countPictures(tester, const Duration(milliseconds: 1000));
      expect(areWritten(tester), false);
      await countPictures(tester, const Duration(seconds: 5));
      expect(areWritten(tester), true);
    });
  });

  group('in Slides', () {
    Map<String, dynamic> slides(List<Map<String, dynamic>> pages) => {
          'system': {'displayLocale': 'de'},
          'festive': {'christmas': {'enabled': false}},
          'gridLayout': {
            'columns': 24, 'rows': 48, 'gap': 8, //
            'modules': [
              {'type': 'module_rotator', 'x': 0, 'y': 0, 'w': 24, 'h': 10, 'config': {'rotationSeconds': 10, 'modules': pages}},
            ],
          },
        };
    final both = slides([{'id': 'clock_1', 'type': 'clock'}, {'id': 'notes_1', 'type': 'notes'}, {'id': 'bins_1', 'type': 'bins'}]);
    bool hasFrame(WidgetTester tester) => tester.widgetList<Container>(find.byType(Container)).any((each) => (each.decoration as BoxDecoration?)?.color == Colors.white.withValues(alpha: 0.03));

    testMirror('without a note it takes no turn', (tester) async {
      await hang(tester, [], config: both);
      for (var turn = 0; turn < 6; turn++) {
        await countPictures(tester, const Duration(seconds: 5), refresh: const Duration(milliseconds: 100));
        expect(find.byType(NotesModule), findsNothing);
      }
    });

    testMirror('a new note is seen at once and without a frame, and then the others have their turn', (tester) async {
      final backend = await hang(tester, [], config: both);
      expect((find.byType(ClockModule).evaluate().length, hasFrame(tester)), (1, true));
      await put(tester, backend, [hello]);
      await tester.pump(const Duration(milliseconds: 500));
      expect((readNotes(tester).length, find.byType(ClockModule).evaluate().length, hasFrame(tester)), (1, 0, false));
      await countPictures(tester, const Duration(seconds: 11), refresh: const Duration(milliseconds: 100));
      expect(find.byType(NotesModule), findsNothing);
      expect(hasFrame(tester), true);
      // Another one, while a different page is seen.
      await put(tester, backend, [training, hello]);
      await tester.pump(const Duration(milliseconds: 500));
      expect(readNotes(tester).first.last, 'Ben 17:10');
    });

    testMirror('it does not write itself again when its turn comes round', (tester) async {
      final backend = await hang(tester, [], config: both);
      await put(tester, backend, [writing(hello)]);
      await countPictures(tester, const Duration(seconds: 5));
      expect(areWritten(tester), true);
      await countPictures(tester, const Duration(seconds: 25), refresh: const Duration(milliseconds: 100));
      while (find.byType(NotesModule).evaluate().isEmpty) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(areWritten(tester), true);
    });

    testMirror('the page that is seen stays when a note goes', (tester) async {
      final backend = await hang(tester, [hello], config: both);
      await tester.pump(const Duration(milliseconds: 500));
      await countPictures(tester, const Duration(seconds: 11), refresh: const Duration(milliseconds: 100));
      final page = find.byType(ClockModule).evaluate().length;
      expect(find.byType(NotesModule), findsNothing);
      await put(tester, backend, []);
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.byType(ClockModule).evaluate().length, page);
    });

    testMirror('beside a note nothing moves', (tester) async {
      await hang(tester, [hello], config: both);
      await countPictures(tester, const Duration(seconds: 2));
      expect(await countPictures(tester, const Duration(seconds: 7)), 0);
    });
  });

  testMirror('every note fits into the smallest place, in one piece', (tester) async {
    const texts = [
      'Das Geburtstagspaket für Oma liegt bei den Nachbarn. Bitte vor sieben abholen, danach sind sie im Theater. Und die Katze hat Hunger! Danke ♥',
      'WWWWWWWW MMMMMMMM WWWWWWWW MMMMMMMM WWWWWWWW MMMMMMMM WWWWWWWW MMMM',
      'Donaudampfschifffahrtsgesellschaft',
      '♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥',
      'a',
    ];
    final backend = await hang(tester, [hello], config: notesOnly(10, 6));
    for (final (index, text) in texts.indexed) {
      await tester.pump(const Duration(seconds: 2));
      await put(tester, backend, [noteOf('$index', text, sent: evening, until: later)]);
      final layout = tester.widget<Handwriting>(find.byType(Handwriting)).layout;
      expect(layout.isWhole, true, reason: text);
      expect(readNotes(tester).single.take(layout.lines.length).join(' ').replaceAll(' ', ''), text.replaceAll(' ', ''));
      final place = tester.getRect(find.byType(NotesModule)), hand = tester.getRect(find.byType(Handwriting));
      expect(place.contains(hand.topLeft) && place.contains(hand.bottomRight - const Offset(1, 1)), true, reason: '$hand in $place');
    }
    expect(tester.takeException(), null);
  });

  testMirror('a word that is too long for every size is cut, and nothing breaks', (tester) async {
    await hang(tester, [noteOf('a', 'W' * 140, sent: evening, until: later)], config: notesOnly(6, 4));
    expect(readNotes(tester), hasLength(1));
    expect(tester.takeException(), null);
  });

  testMirror('new settings do not write a note again', (tester) async {
    final settings = StreamController<Map<String, dynamic>>();
    final backend = FakeBackend(card: {'lines': []})..notes = [writing(hello)];
    await pumpMirror(tester, backend, config: {}, size: portrait, clock: clockFrom(tester, evening), overrides: [configStreamProvider.overrideWith((ref) => settings.stream)]);
    settings.add({...notesOnly(24, 10), 'festive': {'animations': true, 'christmas': {'enabled': false}}});
    await countPictures(tester, const Duration(seconds: 4));
    expect(areWritten(tester), true);
    settings.add({...notesOnly(20, 8), 'festive': {'animations': true, 'christmas': {'enabled': false}}});
    await tester.pump();
    await tester.pump();
    expect((areWritten(tester), readNotes(tester).length), (true, 1));
    await settings.close();
  });
}
