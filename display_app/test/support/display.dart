import 'dart:async';
import 'dart:convert';
import 'dart:ffi' show Abi;
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:mirrorial_display/main.dart';
import 'package:mirrorial_display/services/backend_client.dart';
import 'package:mirrorial_display/services/calendar_service.dart';
import 'package:mirrorial_display/services/config_service.dart';
import 'package:mirrorial_display/services/context_service.dart';
import 'package:mirrorial_display/services/polling.dart';
import 'package:mirrorial_display/services/weather_service.dart';

/// What main() does at the start, and the fonts that come with the app.
Future<void> prepareDisplay() async {
  await initializeDateFormatting('en');
  await initializeDateFormatting('de');
  TestWidgetsFlutterBinding.ensureInitialized();
  GoogleFonts.config.allowRuntimeFetching = false;
  buildDisplayTheme({});
  await GoogleFonts.pendingFonts();
  for (final (family, file) in [('MaterialIcons', 'MaterialIcons-Regular.otf'), ('Handwriting', 'Handwriting.ttf'), ('NoteSigns', 'NoteSigns.ttf')]) {
    await (FontLoader(family)..addFont(rootBundle.load('fonts/$file'))).load();
  }
}

/// Another Flutter version or another system draws letters a little differently. So the pictures are only compared where
/// they were drawn, with the version that builds the display (scripts/build_display.sh). To draw them again:
/// flutter test --update-goldens
final drawsTheSame = FlutterVersion.version == '3.38.4' && Abi.current() == Abi.linuxX64;

/// One card of backend/test/briefCorpus/expected.json as the backend sends it. The file holds each line as
/// "> 10:00 Mia: Schwimmen / Badesachen und Handtuch mitnehmen", with ">" for somebody has to act and "~" for the note.
Map<String, dynamic> cardOf(List<String> texts, {required DateTime until}) {
  final pattern = RegExp(r'^(> )?(?:(Morgen|Tomorrow|Jetzt|Now|Heute|Tonight|Donnerstag|Freitag|Friday) )?(?:(\d\d:\d\d|Abend) )?(.*?)(?: / (.*))?$');
  final notes = texts.where((text) => text.startsWith('~ '));
  return {
    'lines': [
      for (final text in texts.where((text) => !text.startsWith('~ ')))
        if (pattern.firstMatch(text) case final match?)
          {
            'key': match[4],
            'tone': match[1] == null ? 'normal' : 'act',
            'when': {'day': match[2] ?? '', 'time': match[3] ?? ''},
            'main': match[4],
            'detail': match[5]?.split(RegExp(r' · |(?<=\?) ')) ?? [],
            'until': until.toUtc().toIso8601String(),
            'liveUntil': null,
          },
    ],
    'note': notes.isEmpty ? null : notes.single.substring(2),
  };
}

Map<String, dynamic> readExpected() => jsonDecode(File('../backend/test/briefCorpus/expected.json').readAsStringSync());

List<String> expectedCard(String day, String time, String locale) =>
    (readExpected()['days'][day][time][locale] as List).cast<String>();

/// The card of the corpus with the longest German detail.
List<String> longestDetail() => (readExpected()['scenarios']['G03'] as List).cast<String>();

/// A backend that answers the display. [card] null is an outage.
class FakeBackend {
  Map<String, dynamic>? card;
  List<Map<String, dynamic>> birthdays;
  List<Map<String, dynamic>> bins;
  List<Map<String, dynamic>> events;
  List<Map<String, dynamic>> routes; // of the travel time
  String? eventsName; // changes with the events
  final List<http.Request> asked = [];
  List<Map<String, dynamic>> notes = [];
  bool letsNotesWait = true; // answers a question for them only when there is something new, as the real one does
  bool areNotesAway = false;
  int noteQuestions = 0;
  final Set<String> shownNotes = {};
  final _waiting = <Completer<void>>[];
  int statusesToLose = 0; // so many times nobody hears that the display has drawn
  final List<Map<String, dynamic>> statuses = []; // what it has said about that


  FakeBackend({this.card, this.birthdays = const [], this.bins = const [], this.events = const [], this.routes = const [], this.eventsName});

  http.Client get client => MockClient((request) async {
        if (request.url.path == '/api/display/calendar/events') {
          return _json({'events': events});
        }
        if (request.url.path == '/api/display/travel-time' && routes.isNotEmpty) {
          return _json({'updatedAt': '2026-12-24T12:00:00Z', 'items': routes});
        }
        if (request.url.path == '/api/display/status') {
          statuses.add(jsonDecode(request.body));
          if (statuses.length <= statusesToLose) throw http.ClientException('Connection refused');
          return _json({});
        }
        if (request.url.path == '/api/display/notes') return _notesFor(request.url.queryParameters['after']);
        if (RegExp(r'^/api/display/notes/(.*)/shown$').firstMatch(request.url.path) case final match?) {
          if (areNotesAway) throw http.ClientException('Connection refused');
          final isFirst = shownNotes.add(match[1]!);
          return _json({'writes': isFirst && notes.any((note) => note['id'] == match[1] && note['writesItself'] == true)});
        }
        if (request.url.path != '/api/display/context') {
          return http.Response('', 404);
        }
        asked.add(request);
        if (card == null) {
          return http.Response('', 502);
        }
        final body = {'schema': 2, 'card': card, 'birthdays': birthdays, 'bins': bins, if (eventsName != null) 'events': eventsName};
        final etag = '"${jsonEncode(body).hashCode}"';
        return request.headers['if-none-match'] == etag
            ? http.Response('', 304, headers: {'etag': etag})
            : _json({...body, 'generatedAt': DateTime.now().toIso8601String()}, etag: etag);
      });

  /// Somebody writes a note, or takes one away. The newest one is the first.
  void putNotes(List<Map<String, dynamic>> now) {
    notes = now;
    for (final each in _waiting) {
      each.complete();
    }
    _waiting.clear();
  }

  Future<http.Response> _notesFor(String? after) async {
    noteQuestions += 1;
    String tag() => jsonEncode([for (final note in notes) [note['id'], note['until']]]);
    if (letsNotesWait && !areNotesAway && tag() == after) {
      final change = Completer<void>();
      _waiting.add(change);
      await change.future;
    }
    if (areNotesAway) throw http.ClientException('Connection refused');
    return _json({
      'notes': [for (final note in notes) {...note, 'writesItself': note['writesItself'] == true && !shownNotes.contains(note['id'])}],
      'tag': tag(),
    });
  }

  static http.Response _json(Object body, {String? etag}) => http.Response.bytes(utf8.encode(jsonEncode(body)), 200, headers: {if (etag != null) 'etag': etag});
}

/// A test that ends when the display has stopped asking the backend: each service notices it at its next question.
void testMirror(String description, Future<void> Function(WidgetTester tester) body, {bool? skip}) {
  testWidgets(description, (tester) async {
    await body(tester);
    await takeDown(tester);
  }, skip: skip);
}

/// Everything ends as it does when nobody needs it any more, and the next mirror of the same test is a new one.
Future<void> takeDown(WidgetTester tester) async {
  final container = tester.widget<UncontrolledProviderScope>(find.byType(UncontrolledProviderScope)).container;
  await tester.pumpWidget(UncontrolledProviderScope(container: container, child: const SizedBox()));
  await tester.pump();
  await tester.pump(const Duration(minutes: 10));
  await tester.pumpWidget(const SizedBox());
}

/// A clock that starts at [start] and goes on with every pump.
DateTime Function() clockFrom(WidgetTester tester, DateTime start) {
  final begin = tester.binding.clock.now();
  return () => start.add(tester.binding.clock.now().difference(begin));
}

/// The moment in 2026 at which the clock is put forward by an hour, or back. Null where nobody does that.
DateTime? changeOf2026(Duration by) {
  for (var hour = DateTime(2026); hour.year == 2026; hour = hour.add(const Duration(hours: 1))) {
    if (hour.timeZoneOffset - hour.subtract(const Duration(hours: 1)).timeZoneOffset == by) return hour;
  }
  return null;
}

/// Shows the modules of [config] on a mirror of [size], as the app does.
Future<void> pumpMirror(
  WidgetTester tester,
  FakeBackend backend, {
  required Map<String, dynamic> config,
  required Size size,
  required DateTime Function() clock,
  ThemeData? theme,
  WeatherData? weather,
  List<Override> overrides = const [],
  bool asApp = false, // with the rotation of its settings
  bool moves = true, // the festive days, unless the settings of the test say it themselves
}) async {
  config = {...config, 'festive': {'animations': moves, ...?config['festive'] as Map?}};
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final container = ProviderContainer(overrides: [
    configStreamProvider.overrideWith((ref) => Stream.value(config)),
    backendClientProvider.overrideWithValue(BackendClient(client: backend.client, token: '')),
    briefClockProvider.overrideWithValue(clock),
    calendarNowProvider.overrideWith((ref) => Stream.value(clock())),
    if (weather != null) weatherProvider.overrideWith((ref, _) => Stream.value(PollResult((weather: weather, whyNot: null)))),
    ...overrides,
  ]);
  addTearDown(container.dispose);
  await tester.pumpWidget(UncontrolledProviderScope(
    container: container,
    child: asApp
        ? const MirrorialApp()
        : MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: theme ?? buildDisplayTheme(config['theme'] ?? {}),
            home: Scaffold(body: Mirror(config: config)),
          ),
  ));
  await tester.pump();
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 500));
}

/// What is on the glass now.
ui.Image pictureOfGlass(WidgetTester tester) =>
    tester.renderObject<RenderRepaintBoundary>(find.ancestor(of: find.byType(Mirror), matching: find.byType(RepaintBoundary)).first).toImageSync();

/// A mirror as it may hang in a hall, 1080 x 1920: the clock across the top, then the weather, two pages in turn, the brief,
/// room for the face, and the days of the calendar down to the bottom edge.
Map<String, dynamic> hallMirror({Map<String, dynamic> festive = const {}}) => {
      'system': {'displayLocale': 'de'},
      'festive': festive,
      'gridLayout': {
        'columns': 24,
        'rows': 48,
        'gap': 16,
        'modules': [
          {'type': 'clock', 'x': 0, 'y': 0, 'w': 24, 'h': 4, 'align': 'center'},
          {'type': 'weather', 'x': 0, 'y': 4, 'w': 24, 'h': 8, 'config': {'displayName': 'Musterstadt'}},
          {
            'type': 'module_rotator', 'x': 0, 'y': 13, 'w': 24, 'h': 5, //
            'config': {
              'rotationSeconds': 10,
              'modules': [
                {'type': 'home_assistant'},
                {'type': 'travel_time'},
              ],
            },
          },
          {'type': 'daily_brief', 'x': 0, 'y': 18, 'w': 24, 'h': 7},
          {'type': 'calendar', 'x': 0, 'y': 34, 'w': 24, 'h': 14, 'config': {'viewMode': 'day_cards', 'daysToShow': 4}},
        ],
      },
    };

WeatherData weatherOf(String kind) => WeatherData(
      temp: 3,
      feelsLike: 1,
      visualKind: kind,
      forecast: [
        for (var day = 1; day <= 6; day++)
          WeatherForecastItem(date: DateTime(2026, 7, day), minTemp: 1, maxTemp: 6, visualKind: kind),
      ],
    );

int? _drawn;

/// How many pictures the display draws in [time] on a screen that can show 60 in a second. For something that stands still, a
/// longer [refresh] is enough to see that nobody asks for a picture.
Future<int> countPictures(WidgetTester tester, Duration time, {Duration refresh = const Duration(microseconds: 1000000 ~/ 60)}) async {
  if (_drawn == null) {
    tester.binding.addPersistentFrameCallback((_) => _drawn = _drawn! + 1);
  }
  _drawn = 0;
  for (var passed = Duration.zero; passed < time; passed += refresh) {
    await tester.pump(refresh);
  }
  return _drawn!;
}

/// A mirror with nothing but the brief.
Map<String, dynamic> briefOnly({String locale = 'de', Map<String, dynamic> theme = const {}}) => {
      'system': {'displayLocale': locale},
      'theme': theme,
      'gridLayout': {
        'columns': 1,
        'rows': 1,
        'gap': 0,
        'modules': [
          {'type': 'daily_brief', 'x': 0, 'y': 0, 'w': 1, 'h': 1},
        ],
      },
    };
