import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mirrorial_display/services/config_service.dart';
import 'package:mirrorial_display/services/display_preferences.dart';
import 'package:mirrorial_display/services/weather_service.dart';

import 'support/display.dart';

/// The answers of the backend are those of its own test, backend/test/httpWeather.test.js.
final examples = [
  for (final example in jsonDecode(File('../backend/test/fixtures/contract/weather.json').readAsStringSync()) as List) example as Map<String, dynamic>,
];
Map<String, dynamic> get bremen => jsonDecode(jsonEncode(examples.first['answer']));

class WeatherBackend extends FakeBackend {
  /// By the question, as "lat=53.0758&lon=8.8072". Null is an outage.
  Map<String, dynamic>? Function(String question) answer;
  int status = 200;
  final questions = <String>[];

  WeatherBackend(this.answer);

  @override
  http.Client get client => MockClient((request) async {
        if (request.url.path != '/api/display/weather') {
          return http.Response('', 404);
        }
        questions.add(request.url.query);
        final body = answer(request.url.query);
        return http.Response.bytes(utf8.encode(jsonEncode(body ?? {})), body == null ? 503 : status);
      });
}

Map<String, dynamic> part(Map<String, dynamic> settings, {int x = 0}) => {'type': 'weather', 'x': x, 'y': 0, 'w': 1, 'h': 1, 'config': settings};
Map<String, dynamic> mirrorOf(List<Map<String, dynamic>> parts, {String locale = 'de', Map<String, dynamic> more = const {}}) => {
      'system': {'displayLocale': locale},
      ...more,
      'gridLayout': {'columns': parts.length, 'rows': 1, 'gap': 0, 'modules': parts},
    };

const inBremen = {'displayName': 'Bremen', 'location': 'Bremen, Deutschland', 'lat': 53.0758, 'lon': 8.8072};
const inLuebeck = {'displayName': 'Oma', 'location': 'Lübeck, Deutschland', 'lat': 53.8689, 'lon': 10.6873};
const wide = Size(1080, 400);

void main() {
  setUpAll(prepareDisplay);

  final morning = DateTime.parse('2026-03-18T06:02:00.000Z').toLocal();

  testMirror('the answer of the contract on the mirror', (tester) async {
    await pumpMirror(tester, WeatherBackend((_) => bremen), config: mirrorOf([part(inBremen)]), size: wide, clock: clockFrom(tester, morning));
    for (final text in ['Bremen', 'Leicht bewölkt', '6°', 'Gefühlt 3°', 'Regen in ~2 Std.', '11°', '5°']) {
      expect(find.text(text), findsWidgets, reason: text);
    }
  });

  testMirror('at night there is a moon in the place of the sun', (tester) async {
    for (final kind in ['clear', 'partly_cloudy']) {
      for (final isNight in [true, false]) {
        final answer = bremen..['now'] = {'temp': 1.2, 'feelsLike': null, 'kind': kind, 'isNight': isNight};
        await pumpMirror(tester, WeatherBackend((_) => answer), config: mirrorOf([part(inBremen)]), size: const Size(500, 130), clock: clockFrom(tester, morning));
        expect(find.byIcon(Icons.nightlight_round), isNight ? findsWidgets : findsNothing, reason: '$kind $isNight');
        if (isNight) expect(find.byIcon(Icons.wb_sunny_rounded), findsNothing, reason: kind);
      }
    }
  });

  testMirror('two parts show two places, and parts with the same place ask once', (tester) async {
    final backend = WeatherBackend((question) => question.contains('53.8689') ? (bremen..['now'] = {'temp': 1.2, 'feelsLike': null, 'kind': 'snow_showers'}) : bremen);
    await pumpMirror(tester, backend, config: mirrorOf([part(inBremen), part(inLuebeck, x: 1), part(inBremen, x: 2)]), size: const Size(1800, 400), clock: clockFrom(tester, morning));
    expect(find.text('Bremen'), findsNWidgets(2));
    expect(find.text('Oma'), findsOneWidget);
    expect(find.text('Schneeschauer'), findsOneWidget);
    expect(backend.questions, unorderedEquals(['lat=53.0758&lon=8.8072', 'lat=53.8689&lon=10.6873']));
  });

  testMirror('other settings do not load the weather again, another place does', (tester) async {
    final backend = WeatherBackend((_) => bremen);
    final settings = StreamController<Map<String, dynamic>>();
    await pumpMirror(tester, backend, config: {}, size: wide, clock: clockFrom(tester, morning), overrides: [configStreamProvider.overrideWith((ref) => settings.stream)]);
    Future<void> save(Map<String, dynamic> config) async {
      settings.add(jsonDecode(jsonEncode(config)));
      await tester.pump();
      await tester.pump();
    }

    await save(mirrorOf([part(inBremen)]));
    await save(mirrorOf([part(inBremen)], more: {'services': {'calendars': {'colors': {'a': '#38BDF8'}}}, 'theme': {'accentColor': '#B58EC7'}}));
    await save(mirrorOf([part({...inBremen, 'displayName': 'Bei uns'})]));
    expect(find.text('Bei uns'), findsOneWidget);
    expect(backend.questions.length, 1);

    await save(mirrorOf([part(inLuebeck)]));
    expect(backend.questions.length, 2);
  });

  testMirror('without an answer the last weather stays, and later says from when it is', (tester) async {
    final backend = WeatherBackend((_) => bremen);
    await pumpMirror(tester, backend, config: mirrorOf([part(inBremen)]), size: wide, clock: clockFrom(tester, morning));
    backend.answer = (_) => null;
    await tester.pump(const Duration(minutes: 11));
    expect(find.text('6°'), findsOneWidget);
    expect(find.textContaining('Stand'), findsNothing);
    await tester.pump(const Duration(minutes: 1));
    await tester.pump(const Duration(minutes: 1));
    await tester.pump(const Duration(minutes: 2));
    await tester.pump();
    expect(find.text('6°'), findsOneWidget);
    expect(find.text('Stand ${formatClockTime(morning, 'de', use24HourFormat: true)}'), findsOneWidget);
  });

  testMirror('weather that is half a day old is none, also when the backend has forgotten it', (tester) async {
    final backend = WeatherBackend((_) => bremen);
    await pumpMirror(tester, backend, config: mirrorOf([part(inBremen)]), size: wide, clock: clockFrom(tester, morning));
    backend.answer = (_) => null;
    for (var minute = 0; minute < 11 * 60; minute += 1) {
      await tester.pump(const Duration(minutes: 1));
    }
    expect(find.text('6°'), findsOneWidget);
    for (var minute = 0; minute < 80; minute += 1) {
      await tester.pump(const Duration(minutes: 1));
    }
    expect(find.text('6°'), findsNothing);
    expect(find.text('Kein Wetter im Moment'), findsOneWidget);
  });

  testMirror('without weather the part asks every minute, so a key or the Wi-Fi is noticed', (tester) async {
    final backend = WeatherBackend((_) => null);
    await pumpMirror(tester, backend, config: mirrorOf([part(inBremen)]), size: wide, clock: clockFrom(tester, morning));
    Future<void> wait(int minutes) async {
      for (var second = 0; second < 60 * minutes; second += 5) {
        await tester.pump(const Duration(seconds: 5));
      }
    }

    await wait(20);
    expect(find.text('Kein Wetter im Moment'), findsOneWidget);
    final before = backend.questions.length;
    expect(before, inInclusiveRange(15, 25));
    backend.answer = (_) => bremen;
    await wait(2);
    expect(find.text('6°'), findsOneWidget);
    await wait(30);
    expect(backend.questions.length, lessThanOrEqualTo(before + 4), reason: 'with weather every ten minutes');
  });

  const longName = 'Sankt Martin an der Raab bei Oma und Opa';
  for (final align in ['stretch', 'end']) {
    testMirror('neither a long name nor the mark for old weather covers the temperature ($align)', (tester) async {
      final settings = part({...inBremen, 'displayName': longName})..['align'] = align;
      await pumpMirror(tester, WeatherBackend((_) => bremen..['isOld'] = true), config: mirrorOf([settings]), size: const Size(400, 400), clock: clockFrom(tester, morning.add(const Duration(hours: 2))));
      final temperature = tester.getRect(find.text('6°'));
      expect(temperature.right, lessThanOrEqualTo(400));
      for (final other in [find.text(longName), find.textContaining('Stand')]) {
        expect(tester.getRect(other).overlaps(temperature), isFalse);
      }
    });
  }

  for (final (name, parts, names) in [
    ('one small part does not need the name of its town', [part(inBremen)], <String>[]),
    ('small parts for two towns say which town', [part(inBremen), part(inLuebeck, x: 1)], ['Bremen', 'Oma']),
  ]) {
    testMirror(name, (tester) async {
      await pumpMirror(tester, WeatherBackend((_) => bremen), config: mirrorOf(parts), size: Size(400.0 * parts.length, 140), clock: clockFrom(tester, morning));
      expect(find.text('Leicht bewölkt'), findsNWidgets(parts.length));
      for (final town in ['Bremen', 'Oma']) {
        expect(find.text(town), names.contains(town) ? findsOneWidget : findsNothing);
      }
    });
  }

  testMirror('without a name of its own the part shows the town', (tester) async {
    await pumpMirror(tester, WeatherBackend((_) => bremen), config: mirrorOf([part({...inBremen, 'displayName': ' '})]), size: wide, clock: clockFrom(tester, morning));
    expect(find.text('Bremen'), findsOneWidget);
  });

  testMirror('an old answer of the backend says from when it is', (tester) async {
    await pumpMirror(tester, WeatherBackend((_) => bremen..['isOld'] = true), config: mirrorOf([part(inBremen)]), size: wide, clock: clockFrom(tester, morning.add(const Duration(hours: 2))));
    expect(find.text('6°'), findsOneWidget);
    expect(find.text('Stand ${formatClockTime(morning, 'de', use24HourFormat: true)}'), findsOneWidget);
  });

  for (final (name, settings, status, texts) in [
    ('without a place', {'displayName': 'Bremen', 'location': ''}, 200, ['Noch kein Ort für das Wetter']),
    ('with a place that nobody knows', {'displayName': '', 'location': 'Nirgendheim'}, 404, ['Nirgendheim', 'Ort nicht gefunden']),
    ('while the weather service has never answered', inBremen, 503, ['Bremen', 'Kein Wetter im Moment']),
  ]) {
    testMirror('$name the part says so in plain words', (tester) async {
      final backend = WeatherBackend((_) => {})..status = status;
      await pumpMirror(tester, backend, config: mirrorOf([part(settings)]), size: wide, clock: clockFrom(tester, morning));
      final shown = tester.widgetList<Text>(find.byType(Text)).map((text) => text.data);
      expect(shown, texts);
      expect(backend.questions.length, status == 200 ? 0 : 1);
    });
  }

  test('every kind of the backend has a word in both languages', () {
    final kinds = {for (final day in bremen['days'] as List) day['kind'] as String, 'rain', 'snow'};
    expect(kinds.length, 9);
    for (final kind in kinds) {
      final words = {for (final locale in ['de', 'en']) translateDisplayLabel('weather_$kind', locale)};
      expect(words.length, 2, reason: kind);
      expect(words, everyElement(isNot(startsWith('weather_'))));
    }
    expect(translateDisplayLabel('weather_rain_showers', 'de'), 'Regenschauer');
  });

  test('a place is the coordinates, or the name when there are none', () {
    expect(weatherQuestionOf(inBremen), '/api/display/weather?lat=53.0758&lon=8.8072');
    expect(Uri.parse(weatherQuestionOf({'location': ' Lübeck & Umland ', 'lat': null, 'lon': null})!).queryParameters, {'q': 'Lübeck & Umland'});
    expect(weatherQuestionOf({'lat': 53.1, 'location': ' '}), null);
  });

  test('what comes next: the first other weather in the next six hours', () {
    final now = DateTime.utc(2026, 3, 18, 6, 50);
    String? next(String present, List<String> hours) {
      final change = WeatherData(
        temp: 6,
        visualKind: present,
        hours: [for (final (index, kind) in hours.indexed) (start: DateTime.utc(2026, 3, 18, 6 + index), kind: kind, isNight: false, temp: 6, rain: null)],
      ).changeAfter(now);
      return change == null ? null : '${change.code} ${change.hoursUntil}';
    }

    expect(next('cloudy', ['rain', 'cloudy', 'rain_showers']), 'rain_start 1', reason: 'the hour that has begun does not count');
    expect(next('rain', ['rain', 'rain_showers', 'rain']), null);
    expect(next('snow_showers', ['snow', 'snow', 'cloudy']), 'snow_eases 1');
    expect(next('rain', ['rain', 'cloudy']), 'rain_eases 1');
    expect(next('clear', ['clear', 'clear', 'clear', 'storm']), 'storm_start 2');
    expect(next('clear', ['clear', 'clear', 'clear', 'clear', 'clear', 'clear', 'clear', 'fog']), null, reason: 'more than six hours away');
    expect(next('fog', ['fog', 'clear']), 'fog_lifts 1');
    expect(next('rain', ['rain', 'clear']), 'conditions_shift 1');
    expect(next('cloudy', []), null);
  });
}
