import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mirrorial_display/widgets/modules/hours_ahead_module.dart';

import 'display.dart';

/// A backend that knows the weather too, by the question, as "lat=53.0758&lon=8.8072". Null is an outage of the weather.
class HoursBackend extends FakeBackend {
  Map<String, dynamic>? Function(String question) weather;
  bool isAway = false;

  /// How long the calendars and the weather take to answer, so that a picture for them is not one with that for the brief.
  Duration patience = Duration.zero;

  HoursBackend({Map<String, dynamic>? weather, super.events}) : weather = ((_) => weather), super(card: {'lines': []});

  @override
  http.Client get client {
    final rest = super.client;
    return MockClient((request) async {
      if (isAway) return http.Response('', 502);
      if (patience > Duration.zero && request.url.path != '/api/display/context') await Future<void>.delayed(patience);
      if (request.url.path != '/api/display/weather') return rest.get(request.url, headers: request.headers);
      final answer = weather(request.url.query);
      return http.Response.bytes(utf8.encode(jsonEncode(answer ?? {})), answer == null ? 503 : 200);
    });
  }
}

/// The weather as the backend sends it at [at]: for each hour from the present one on its kind, its warmth and its chance of rain.
Map<String, dynamic> weatherFrom(DateTime at, List<(String, num, int?)> hours, {(String, num)? now, bool isOld = false}) {
  final hour = at.subtract(Duration(minutes: at.minute, seconds: at.second));
  return {
    'at': at.toUtc().toIso8601String(),
    'isOld': isOld,
    'now': {'temp': now?.$2 ?? hours.first.$2, 'feelsLike': null, 'kind': now?.$1 ?? hours.first.$1, 'isNight': false},
    'hours': [
      for (final (index, (kind, temp, rain)) in hours.indexed)
        {'at': hour.add(Duration(hours: index)).toUtc().toIso8601String(), 'temp': temp, 'kind': kind, 'isNight': false, 'rain': rain},
    ],
    'days': [],
  };
}

Map<String, dynamic> timed(String title, DateTime start, DateTime end, {String color = '#38bdf8', bool isAllDay = false}) =>
    {'id': title, 'title': title, 'start': start.toIso8601String(), 'end': end.toIso8601String(), 'isAllDay': isAllDay, 'calendarColor': color};

const bremen = {'displayName': 'Bremen', 'location': 'Bremen, Deutschland', 'lat': 53.0758, 'lon': 8.8072};

/// A mirror with nothing but the next hours, on a place of the real grid. The weather parts are only on it when it hangs the other
/// way round: so they say which town it is, and do not draw anything themselves.
Map<String, dynamic> hoursOnly(int w, int h, {bool isUpright = true, String align = 'stretch', String locale = 'de', String timeFormat = '24h', num fontSize = 16, num gap = 8, List<Map<String, dynamic>> towns = const [bremen]}) {
  Map<String, dynamic> grid(bool isUpright, List<Map<String, dynamic>> modules) => {'columns': isUpright ? 24 : 30, 'rows': isUpright ? 48 : 20, 'gap': gap, 'modules': modules};
  return {
    'system': {'displayLocale': locale, 'timeFormat': timeFormat},
    'theme': {'fontSizeBase': fontSize},
    'festive': {'christmas': {'enabled': false}}, // it would move everything
    'gridLayouts': {
      isUpright ? 'portrait' : 'landscape': grid(isUpright, [
        {'type': 'hours_ahead', 'x': 0, 'y': 0, 'w': w, 'h': h, 'align': align, 'config': {}},
      ]),
      isUpright ? 'landscape' : 'portrait': grid(!isUpright, [
        for (final town in towns) {'type': 'weather', 'x': 0, 'y': 0, 'w': 5, 'h': 5, 'config': town},
      ]),
    },
  };
}

final _strip = find.byType(HoursAheadModule);

/// Every text of the module, in the order of the widgets.
List<String> readHours(WidgetTester tester) =>
    tester.widgetList<Text>(find.descendant(of: _strip, matching: find.byType(Text))).map((text) => text.data!).toList();

/// The names of the columns: the hours, and the day that begins.
List<String> columnsOf(WidgetTester tester) => readHours(tester).where(RegExp(r'^(\d\d:00|\d+ [AP]M|[A-Z][a-z]\.|[A-Z][a-z][a-z])$').hasMatch).toList();

Finder inHours(String text) => find.descendant(of: _strip, matching: find.text(text));

final midnightLine = find.descendant(of: _strip, matching: find.byType(ColoredBox));

/// The line of an entry, by its colour.
Finder barOf(String color) => find.descendant(
      of: _strip,
      matching: find.byWidgetPredicate((widget) =>
          widget is DecoratedBox &&
          switch (widget.decoration) {
            BoxDecoration(gradient: LinearGradient(:final colors)) => colors[1] == Color(int.parse(color.substring(1), radix: 16) | 0xFF000000),
            _ => false,
          }),
    );
