import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mirrorial_display/models/air.dart';
import 'package:mirrorial_display/widgets/modules/air_module.dart';

import 'departures.dart' show mirrorWith;
import 'display.dart';
import 'layouts.dart';

final april = DateTime(2026, 4, 18, 7, 2);

/// A backend that knows the air too. Null is a place that nobody has ever answered for.
class AirBackend extends FakeBackend {
  Map<String, dynamic>? air;
  int status = 503; // without an answer
  final List<String> questions = [];

  AirBackend(this.air, {super.card = const {'lines': []}, super.bins, super.events});

  @override
  http.Client get client {
    final rest = super.client;
    return MockClient((request) async {
      if (request.url.path != '/api/display/air') return rest.get(request.url, headers: request.headers);
      questions.add('${request.url.path}?${request.url.query}');
      return http.Response.bytes(utf8.encode(jsonEncode(air ?? {'code': 'network'})), air == null ? status : 200);
    });
  }
}

Map<String, dynamic> raised(String what, [String level = 'high']) => {'what': what, 'level': level, 'isHigh': level != 'moderate'};
Map<String, dynamic> uv(int value, int hour, {bool isNow = false}) =>
    {...raised('uv', value < 6 ? 'moderate' : 'high'), 'value': value, 'at': DateTime(2026, 4, 18, hour).toUtc().toIso8601String(), 'isNow': isNow};

Map<String, dynamic> airOf(List<Map<String, dynamic>> raised, {bool hasPollen = true, bool isOld = false, DateTime? at}) => {
      'at': (at ?? april).toUtc().toIso8601String(), 'isOld': isOld, 'until': DateTime(2026, 4, 19).toUtc().toIso8601String(), 'hasPollen': hasPollen, 'raised': raised, //
    };

final everythingRaised = [raised('birch'), raised('grass', 'very_high'), uv(7, 13), raised('air', 'poor'), raised('alder', 'moderate')];

Map<String, dynamic> airPart(int w, int h, {Iterable<String> pollen = AirDay.pollen, bool uv = true, bool air = true, String align = 'stretch'}) => {
      'type': 'air', 'x': 0, 'y': 0, 'w': w, 'h': h, 'align': align, //
      'config': {'pollen': {for (final kind in AirDay.pollen) kind: pollen.contains(kind)}, 'uv': uv, 'air': air},
    };

/// The weather part hangs on the side of the mirror that nobody sees, and gives the place.
const inBerlin = {'type': 'weather', 'x': 0, 'y': 0, 'w': 5, 'h': 5, 'config': {'location': 'Berlin', 'displayName': '', 'lat': 52.52, 'lon': 13.41}};

Future<void> hangAir(WidgetTester tester, AirBackend backend, {Map<String, dynamic>? part, bool hasPlace = true, Size size = portrait, String locale = 'de', num fontSize = 16, DateTime Function()? clock}) async {
  if (find.byType(UncontrolledProviderScope).evaluate().isNotEmpty) await takeDown(tester); // the next mirror is a new one
  final isUpright = size == portrait;
  final config = mirrorWith([part ?? airPart(12, 6)], isUpright: isUpright, locale: locale, fontSize: fontSize);
  if (hasPlace) ((config['gridLayouts'] as Map)[isUpright ? 'landscape' : 'portrait'] as Map)['modules'] = [inBerlin];
  await pumpMirror(tester, backend, config: config, size: size, clock: clock ?? clockFrom(tester, april));
}

final airTile = find.byType(AirModule);

/// What the tile says, line by line: "Birkenpollen hoch".
List<String> readAir(WidgetTester tester) {
  final lines = <double, List<String>>{};
  for (final element in find.descendant(of: airTile, matching: find.byType(Text)).evaluate()) {
    (lines[tester.getCenter(find.byWidget(element.widget)).dy.roundToDouble()] ??= []).add((element.widget as Text).data!);
  }
  return [for (final MapEntry(value: words) in lines.entries) words.join(' ')];
}

Color? airColor(WidgetTester tester, String text) => tester.widget<Text>(find.descendant(of: airTile, matching: find.text(text)).first).style!.color;
