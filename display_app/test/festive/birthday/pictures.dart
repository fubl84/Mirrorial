/// Not a test: pictures and films of a birthday on a whole mirror, for people to look at. All names and dates are invented.
///
/// SHOTS=/some/folder flutter test test/festive/birthday/pictures.dart
/// FONTS=/folder with Montserrat-*.ttf draws them in that font. ONLY=text draws those whose name contains the text.
/// FILM=1 also makes the films, which need ffmpeg.
library;

import 'dart:io';

import 'package:flutter/material.dart' show ThemeData;
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/main.dart';
import 'package:mirrorial_display/services/ha_service.dart';
import 'package:mirrorial_display/services/weather_service.dart';

import '../../support/display.dart';
import '../../support/pictures.dart';

const _portrait = Size(1080, 1920), _landscape = Size(1920, 1080);
/// Everything hangs, and the greeting is written.
const _untilWritten = Duration(seconds: 7);
final _only = Platform.environment['ONLY'] ?? '';
final _fonts = Platform.environment['FONTS'];

const _mia = [{'name': 'Mia', 'day': '2027-03-14', 'turning': 9}];
const _two = [{'name': 'Mia', 'day': '2027-03-14', 'turning': 9}, {'name': 'Ben', 'day': '2027-03-14', 'turning': null}];
const _long = [{'name': 'Maximiliana-Sophie', 'day': '2027-03-14', 'turning': null}];
const _christmas = [{'name': 'Mia', 'day': '2026-12-27', 'turning': 9}];
const _eve = [{'name': 'Mia', 'day': '2026-12-24', 'turning': 9}];

const _brief = ['> 16:30 Ben: Schwimmen / Handtuch und Badekappe mitnehmen', '19:00 Elternabend 3b', '~ Morgen Regen am Nachmittag'];
const _full = ['> 16:30 Ben: Schwimmen / Handtuch, Badekappe und die neue Brille mitnehmen', '18:00 Lena: Probe für das Konzert in der Kirche', '19:00 Elternabend 3b in der Aula der Schule', '~ Morgen Regen am Nachmittag'];

/// The calendar is up to the brief.
Map<String, dynamic> _withoutFreeRoom(Map<String, dynamic> config) {
  (config['gridLayout']['modules'] as List).last.addAll({'y': 25, 'h': 23});
  return config;
}

void main() {
  if (pictureFolder == null) return;
  setUpAll(() async {
    await prepareDisplay();
    await loadIcons();
    if (_fonts != null) {
      final loader = FontLoader('Montserrat');
      for (final weight in ['Regular', 'Medium', 'Bold']) {
        loader.addFont(Future.value(ByteData.sublistView(File('$_fonts/Montserrat-$weight.ttf').readAsBytesSync())));
      }
      await loader.load();
    }
    Directory(pictureFolder!).createSync(recursive: true);
  });

  void picture(String name, DateTime time, {Size size = _portrait, List<Map<String, dynamic>> birthdays = _mia, String locale = 'de', List<String> brief = _brief, Map<String, dynamic> Function(Map<String, dynamic>)? change}) {
    testMirror(name, skip: !name.contains(_only), (tester) async {
      await _hang(tester, time, size, birthdays, locale: locale, brief: brief, change: change);
      await passTime(tester, _untilWritten);
      await savePicture(tester, name);
    });
  }

  picture('before_3_days', DateTime(2027, 3, 11, 19, 47));
  picture('before_2_days', DateTime(2027, 3, 12, 19, 47));
  picture('before_1_day', DateTime(2027, 3, 13, 21, 12));
  picture('before_1_day_landscape', DateTime(2027, 3, 13, 21, 12), size: _landscape);
  picture('before_1_day_two_people', DateTime(2027, 3, 13, 21, 12), birthdays: _two);
  picture('before_2_days_long_name', DateTime(2027, 3, 12, 19, 47), birthdays: _long);
  picture('before_2_days_english', DateTime(2027, 3, 12, 19, 47), locale: 'en');
  picture('before_1_day_at_christmas', DateTime(2026, 12, 26, 21, 12), birthdays: _christmas);
  picture('before_1_day_no_clock', DateTime(2027, 3, 13, 21, 12), change: (config) => config..['gridLayout']['modules'].removeAt(0));

  picture('day', DateTime(2027, 3, 14, 9, 41));
  picture('day_landscape', DateTime(2027, 3, 14, 9, 41), size: _landscape);
  picture('day_two_people', DateTime(2027, 3, 14, 9, 41), birthdays: _two);
  picture('day_long_name_english', DateTime(2027, 3, 14, 9, 41), birthdays: _long, locale: 'en');
  picture('day_at_christmas', DateTime(2026, 12, 27, 9, 41), birthdays: _christmas);
  picture('day_at_christmas_landscape', DateTime(2026, 12, 27, 9, 41), birthdays: _christmas, size: _landscape);

  picture('day_at_christmas_paper', DateTime(2026, 12, 27, 9, 41), birthdays: _christmas, change: (config) => config
    ..['festive'] = {
      'christmas': {'look': 'paper'},
    });

  picture('day_no_clock', DateTime(2027, 3, 14, 9, 41), change: (config) => config..['gridLayout']['modules'].removeAt(0));
  picture('day_full', DateTime(2027, 3, 14, 9, 41), brief: _full, change: _withoutFreeRoom);
  picture('day_full_at_christmas', DateTime(2026, 12, 27, 9, 41), birthdays: _christmas, brief: _full, change: _withoutFreeRoom);
  picture('day_try_out_without_a_name', DateTime(2027, 7, 14, 9, 41), birthdays: const [], change: (config) => config
    ..['festive'] = {
      'tryOut': {'mode': 'birthday', 'until': DateTime(2027, 7, 14, 9, 42, 50).toUtc().toIso8601String()},
    });
  picture('day_on_christmas_eve_1', DateTime(2026, 12, 24, 20, 14, 20), birthdays: _eve);
  picture('day_on_christmas_eve_2', DateTime(2026, 12, 24, 20, 15), birthdays: _eve);
  picture('before_1_day_at_christmas_landscape', DateTime(2026, 12, 26, 21, 12), birthdays: _christmas, size: _landscape);
  for (final (name, seconds) in const [('hour_1_mouse', 2.6), ('hour_2_blows', 3.45), ('hour_3_rocket', 4.9), ('hour_4_firework', 5.45), ('hour_5_fireworks', 6.8), ('hour_6_fireworks', 8.2), ('hour_7_written', 12.4)]) {
    picture(name, DateTime(2027, 3, 14, 14).add(Duration(milliseconds: (seconds * 1000).round()) - _untilWritten));
  }

  void film(String name, DateTime start, Duration length, {List<Map<String, dynamic>> birthdays = _mia, String? filter}) {
    testMirror('film_$name', skip: Platform.environment['FILM'] != '1' || !'film_$name'.contains(_only), (tester) async {
      await _hang(tester, start.subtract(_untilWritten), _portrait, birthdays);
      await passTime(tester, _untilWritten);
      await saveFilm(tester, name, length, filter: filter ?? 'crop=1080:500:0:0');
    });
  }

  film('mouse', DateTime(2027, 3, 11, 13, 59, 59), const Duration(seconds: 12));
  film('balloons', DateTime(2027, 3, 11, 8, 59, 59), const Duration(seconds: 10));
  film('robin', DateTime(2027, 3, 13, 13, 59, 59), const Duration(seconds: 11));
  film('midnight', DateTime(2027, 3, 13, 23, 59, 58), const Duration(seconds: 31), filter: 'scale=720:-2');
  film('hour', DateTime(2027, 3, 14, 13, 59, 58), const Duration(seconds: 20), filter: 'crop=1080:700:0:700');
  film('hour_at_christmas', DateTime(2026, 12, 27, 13, 59, 58), const Duration(seconds: 20), birthdays: _christmas, filter: 'scale=720:-2');
  film('mouse_throws', DateTime(2027, 3, 13, 8, 59, 59), const Duration(seconds: 12));
}

Future<void> _hang(WidgetTester tester, DateTime time, Size size, List<Map<String, dynamic>> birthdays, {String locale = 'de', List<String> brief = _brief, Map<String, dynamic> Function(Map<String, dynamic>)? change}) {
  final config = familyMirror(size, locale: locale);
  final isWinter = time.month == 12;
  final theme = buildDisplayTheme(config['theme']);
  String two(int number) => '$number'.padLeft(2, '0');
  return pumpMirror(
    tester,
    FakeBackend(
      card: cardOf(brief, until: time.add(const Duration(days: 1))),
      birthdays: birthdays,
      events: [
        for (final (day, from, to, title) in const [(0, 16, 17, 'Ben: Schwimmen'), (0, 19, 21, 'Elternabend 3b'), (1, 12, 14, 'Oma Rosi'), (2, 10, 11, 'Zahnarzt'), (2, 15, 17, 'Jonas: Kino'), (3, 17, 18, 'Lena: Chor')])
          if (time.add(Duration(days: day)) case final date)
            {'id': title, 'title': title, 'start': '${date.year}-${two(date.month)}-${two(date.day)}T$from:00:00', 'end': '${date.year}-${two(date.month)}-${two(date.day)}T$to:00:00'},
      ],
    ),
    config: change == null ? config : change(config),
    size: size,
    clock: clockFrom(tester, time),
    theme: _fonts == null ? null : _inMontserrat(theme),
    weather: isWinter ? winterWeather : _spring(time),
    overrides: [haProvider.overrideWith((ref) => FamilyHome())],
  );
}

ThemeData _inMontserrat(ThemeData theme) => theme.copyWith(textTheme: theme.textTheme.apply(fontFamily: 'Montserrat'));

WeatherData _spring(DateTime now) => WeatherData(
      temp: 9,
      feelsLike: 7,
      condition: 'Clouds',
      icon: '03d',
      locationLabel: 'Tannenried',
      visualKind: 'partly_cloudy',
      forecast: [
        for (final (i, (low, high, kind)) in const [(3.0, 11.0, 'partly_cloudy'), (5.0, 9.0, 'rain'), (2.0, 13.0, 'clear'), (4.0, 12.0, 'cloudy'), (3.0, 10.0, 'rain')].indexed)
          WeatherForecastItem(date: DateTime(now.year, now.month, now.day + i), minTemp: low, maxTemp: high, icon: '', visualKind: kind),
      ],
    );
