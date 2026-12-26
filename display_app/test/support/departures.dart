import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mirrorial_display/widgets/modules/departures_module.dart';

import 'display.dart';

/// A backend that knows the departures too, by the name of the stop. Null is a stop that nobody has ever answered for.
class BoardBackend extends FakeBackend {
  Map<String, dynamic>? Function(Map<String, dynamic> question) board;
  bool isAway = false;
  final List<Map<String, dynamic>> questions = [];

  BoardBackend(this.board, {super.card = const {'lines': []}, super.bins, super.events});

  @override
  http.Client get client {
    final rest = super.client;
    return MockClient((request) async {
      if (request.url.path != '/api/display/departures') return rest.get(request.url, headers: request.headers);
      questions.add(jsonDecode(request.body));
      final answer = isAway ? null : board(questions.last);
      return http.Response.bytes(utf8.encode(jsonEncode(answer ?? {'code': 'network', 'nextIn': 60})), answer == null ? 503 : 200);
    });
  }
}

/// One that leaves at [at]. With [late], in minutes, somebody has seen it, also with 0.
Map<String, dynamic> leaves(DateTime at, String line, String to, {int? late, bool isCancelled = false, String platform = ''}) => {
      'line': line,
      'to': to,
      'at': at.add(Duration(minutes: late ?? 0)).toUtc().toIso8601String(),
      'planned': at.toUtc().toIso8601String(),
      'isLive': late != null,
      'isCancelled': isCancelled,
      'platform': platform,
    };

/// An answer of the backend, which Transitous gave at [at].
Map<String, dynamic> boardOf(DateTime at, List<Map<String, dynamic>> departures, {bool isOld = false, int nextIn = 300}) =>
    {'at': at.toUtc().toIso8601String(), 'isOld': isOld, 'nextIn': nextIn, 'departures': departures};

const amStern = {'name': 'Am Stern', 'town': 'Bremen', 'lat': 53.0897, 'lon': 8.8372};

Map<String, dynamic> departuresPart(int w, int h, {Map<String, dynamic>? stop = amStern, int walkMinutes = 0, List<Map<String, dynamic>> lines = const [], String align = 'stretch', int y = 0}) => {
      'type': 'departures', 'x': 0, 'y': y, 'w': w, 'h': h, 'align': align, //
      'config': {'stop': stop ?? {'name': '', 'town': '', 'lat': null, 'lon': null}, 'walkMinutes': walkMinutes, 'lines': lines},
    };

/// A mirror with nothing but these parts, on the real grid.
Map<String, dynamic> mirrorWith(List<Map<String, dynamic>> parts, {bool isUpright = true, String locale = 'de', String timeFormat = '24h', num fontSize = 16, num gap = 8}) => {
      'system': {'displayLocale': locale, 'timeFormat': timeFormat},
      'theme': {'fontSizeBase': fontSize},
      'festive': {'christmas': {'enabled': false}}, // it would move everything
      'gridLayouts': {
        isUpright ? 'portrait' : 'landscape': {'columns': isUpright ? 24 : 30, 'rows': isUpright ? 48 : 20, 'gap': gap, 'modules': parts},
        isUpright ? 'landscape' : 'portrait': {'columns': 30, 'rows': 20, 'gap': gap, 'modules': []},
      },
    };

final departuresTile = find.byType(DeparturesModule);

/// Every text of the module, row by row.
List<String> readDepartures(WidgetTester tester) =>
    tester.widgetList<Text>(find.descendant(of: departuresTile, matching: find.byType(Text))).map((text) => text.data!).where((text) => text.isNotEmpty).toList();

/// Only the rows, each as one text.
List<String> departureRows(WidgetTester tester) => [
      for (final row in find.descendant(of: departuresTile, matching: find.byType(Row)).evaluate())
        [for (final text in tester.widgetList<Text>(find.descendant(of: find.byWidget(row.widget), matching: find.byType(Text)))) if (text.data!.isNotEmpty) text.data!].join(' | '),
    ];

Text departureText(WidgetTester tester, String text) => tester.widget<Text>(find.descendant(of: departuresTile, matching: find.text(text)).first);
