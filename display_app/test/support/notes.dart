import 'package:flutter/material.dart';
import 'package:mirrorial_display/widgets/handwriting.dart';
import 'package:flutter_test/flutter_test.dart';

const colors = {'Lena': '#f79cc6', 'Ben': '#74d9ac', 'Mia': '#f7bd63', 'Jonas': '#7cc8f5'};

/// A note as the backend sends it.
Map<String, dynamic> noteOf(String id, String text, {String name = 'Lena', DateTime? sent, DateTime? until, bool writesItself = false}) => {
      'id': id,
      'text': text,
      'name': name,
      'color': colors[name] ?? '',
      'sent': sent?.toUtc().toIso8601String(),
      'until': until?.toUtc().toIso8601String(),
      'writesItself': writesItself,
    };

/// A mirror with nothing but the notes, on a place of the real grid.
Map<String, dynamic> notesOnly(int w, int h, {bool isUpright = true, String align = 'stretch', String locale = 'de', num fontSize = 16, String timeFormat = '24h', String font = 'Roboto'}) => {
      'system': {'displayLocale': locale, 'timeFormat': timeFormat},
      'theme': {'fontSizeBase': fontSize, 'fontFamily': font},
      'festive': {'christmas': {'enabled': false}}, // it would move everything
      'gridLayout': {
        'columns': isUpright ? 24 : 30,
        'rows': isUpright ? 48 : 20,
        'gap': 8,
        'modules': [
          {'id': 'notes_1', 'type': 'notes', 'x': 0, 'y': 0, 'w': w, 'h': h, 'align': align, 'config': {}},
        ],
      },
    };

/// What stands on the glass, each note as its lines, and its name with the time.
List<List<String>> readNotes(WidgetTester tester) => [
      for (final note in find.byType(Handwriting).evaluate())
        [
          for (final text in find.descendant(of: find.byWidget(note.widget), matching: find.byType(Text)).evaluate()) (text.widget as Text).textSpan!.toPlainText().replaceAll('  ', ' '),
        ],
    ];

/// Whether all of them are written to the end.
bool areWritten(WidgetTester tester) => tester.widgetList<Handwriting>(find.byType(Handwriting)).every((note) => note.pen == null);

/// How much of the newest one is written. Null when all of it is there.
double? penOf(WidgetTester tester) => tester.widget<Handwriting>(find.byType(Handwriting).first).pen?.value;
