/// Not a test: pictures and films of Christmas on a whole mirror, for people to look at. All contents are invented.
///
/// SHOTS=/some/folder flutter test test/festive/pictures.dart
/// LOOK=paper draws only that look. FILM=1 also makes the films, which need ffmpeg.
library;

import 'dart:io';
import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/season.dart';
import 'package:mirrorial_display/services/ha_service.dart';

import '../support/display.dart';
import '../support/pictures.dart';

const _portrait = Size(1080, 1920), _landscape = Size(1920, 1080);

void main() {
  if (pictureFolder == null) return;
  setUpAll(() async {
    await prepareDisplay();
    await loadIcons();
    Directory(pictureFolder!).createSync(recursive: true);
  });

  final looks = [for (final look in LookName.values) if ((Platform.environment['LOOK'] ?? look.name) == look.name) look];
  for (final look in looks) {
    for (final (name, size, time) in [
      ('day', _portrait, DateTime(2026, 12, 25, 15, 40)),
      ('day_landscape', _landscape, DateTime(2026, 12, 25, 15, 40)),
      ('eve_1_afternoon', _portrait, DateTime(2026, 12, 24, 15, 40)),
      ('eve_2_lamps', _portrait, DateTime(2026, 12, 24, 17, 59, 58)),
      ('eve_3_greeting', _portrait, DateTime(2026, 12, 24, 18, 0, 5, 500)),
      ('eve_4_evening', _portrait, DateTime(2026, 12, 24, 20, 15)),
      ('eve_5_evening_landscape', _landscape, DateTime(2026, 12, 24, 20, 15)),
    ]) {
      testMirror('${look.name}_$name', (tester) async {
        await _hang(tester, look, size, time);
        await passTime(tester, const Duration(seconds: 6));
        await savePicture(tester, '${look.name}_$name');
      });
    }

    testMirror('${look.name}_film', skip: Platform.environment['FILM'] != '1', (tester) async {
      await _hang(tester, look, _portrait, DateTime(2026, 12, 24, 17, 59, 50));
      await passTime(tester, const Duration(seconds: 6));
      await saveFilm(tester, '${look.name}_eve_18_00', const Duration(seconds: 24));
    });
  }
}

Future<void> _hang(WidgetTester tester, LookName look, Size size, DateTime time) => pumpMirror(
      tester,
      FakeBackend(
        card: cardOf(
          ['> 16:30 Mia: Krippenspiel / Engelsflügel und Kerze mitnehmen', '19:00 Raclette mit Tante Hilde', 'Morgen 12:00 Gans bei Oma Rosi'],
          until: time.add(const Duration(days: 1)),
        ),
        events: _events,
      ),
      config: familyMirror(size, festive: {
        'christmas': {'look': look.name},
      }),
      size: size,
      clock: clockFrom(tester, time),
      weather: winterWeather,
      overrides: [haProvider.overrideWith((ref) => FamilyHome())],
    );

final _events = [
  for (final (day, from, to, title) in const [
    (24, 16, 17, 'Mia: Krippenspiel'),
    (24, 19, 22, 'Raclette'),
    (25, 12, 14, 'Gans bei Oma Rosi'),
    (26, 11, 13, 'Winterwald'),
    (27, 15, 17, 'Jonas: Kino'),
    (28, 10, 11, 'Ben: Geige'),
  ])
    {'id': title, 'title': title, 'start': '2026-12-${day}T$from:00:00', 'end': '2026-12-${day}T$to:00:00'},
];
