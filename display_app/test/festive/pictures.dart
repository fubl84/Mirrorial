/// Not a test: pictures and films of Christmas on a whole mirror, for people to look at. All contents are invented.
///
/// SHOTS=/some/folder flutter test test/festive/pictures.dart
/// LOOK=paper draws only that look. FILM=1 also makes the films, which need ffmpeg.
library;

import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/season.dart';
import 'package:mirrorial_display/services/ha_service.dart';
import 'package:mirrorial_display/services/weather_service.dart';

import '../support/display.dart';

final _folder = Platform.environment['SHOTS'];
const _portrait = Size(1080, 1920), _landscape = Size(1920, 1080);

void main() {
  if (_folder == null) return;
  setUpAll(() async {
    await prepareDisplay();
    await _loadIcons();
    Directory(_folder!).createSync(recursive: true);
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
        await _pass(tester, const Duration(seconds: 6));
        await _save(tester, '${look.name}_$name');
      });
    }

    testMirror('${look.name}_film', skip: Platform.environment['FILM'] != '1', (tester) async {
      await _hang(tester, look, _portrait, DateTime(2026, 12, 24, 17, 59, 50));
      await _pass(tester, const Duration(seconds: 6));
      await _film(tester, '${look.name}_eve_18_00', const Duration(seconds: 24));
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
      config: _config(look, size),
      size: size,
      clock: clockFrom(tester, time),
      weather: _weather,
      overrides: [haProvider.overrideWith((ref) => _Home())],
    );

/// Lets [time] pass at the pace of the festive layers.
Future<void> _pass(WidgetTester tester, Duration time) async {
  const picture = Duration(microseconds: 1000000 ~/ 15);
  for (var passed = Duration.zero; passed < time; passed += picture) {
    await tester.pump(picture);
  }
}

Future<void> _save(WidgetTester tester, String name) async {
  final image = pictureOfGlass(tester);
  await tester.runAsync(() async {
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    File('$_folder/$name.png').writeAsBytesSync(bytes!.buffer.asUint8List());
  });
  image.dispose();
}

/// Fifteen pictures a second, as on the mirror, at half its size.
Future<void> _film(WidgetTester tester, String name, Duration length) async {
  final ffmpeg = (await tester.runAsync(() => Process.start('ffmpeg', [
        ...['-y', '-loglevel', 'error', '-threads', '4', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '1080x1920', '-r', '15', '-i', '-'],
        ...['-vf', 'scale=iw/2:ih/2:flags=area', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'],
        '$_folder/$name.mp4',
      ])))!;
  const picture = Duration(microseconds: 1000000 ~/ 15);
  for (var passed = Duration.zero; passed < length; passed += picture) {
    await tester.pump(picture);
    final image = pictureOfGlass(tester);
    await tester.runAsync(() async {
      ffmpeg.stdin.add((await image.toByteData())!.buffer.asUint8List());
      await ffmpeg.stdin.flush();
    });
    image.dispose();
  }
  final exitCode = await tester.runAsync(() async {
    await ffmpeg.stdin.close();
    return ffmpeg.exitCode;
  });
  expect(exitCode, 0);
}

/// The icons of the modules. Tests know only the fonts that they load themselves.
Future<void> _loadIcons() async {
  final sdk = File(Platform.resolvedExecutable).parent.parent.parent.parent;
  final font = File('${sdk.path}/artifacts/material_fonts/MaterialIcons-Regular.otf').readAsBytesSync();
  await (FontLoader('MaterialIcons')..addFont(Future.value(ByteData.sublistView(font)))).load();
}

/// A layout like the one of the family.
Map<String, dynamic> _config(LookName look, Size size) {
  final isTall = size.height > size.width;
  return {
    'system': {'displayLocale': 'de'},
    'theme': {'primaryColor': '#FFFFFF', 'secondaryColor': '#9A9AA6', 'accentColor': '#b58ec7', 'fontSizeBase': 16},
    'festive': {
      'christmas': {'look': look.name},
    },
    'gridLayout': {
      'columns': 24,
      'rows': isTall ? 48 : 24,
      'gap': 16,
      'modules': [
        for (final (type, config, tall, wide) in _modules)
          if ((isTall ? tall : wide) case (final x, final y, final w, final h))
            {'type': type, 'x': x, 'y': y, 'w': w, 'h': h, 'align': type == 'clock' ? 'center' : 'stretch', 'config': config},
      ],
    },
  };
}

const _modules = <(String, Map<String, dynamic>, (int, int, int, int), (int, int, int, int))>[
  ('clock', {}, (0, 0, 24, 4), (0, 0, 24, 3)),
  ('weather', {'forecastDays': 5}, (0, 4, 24, 8), (0, 3, 12, 8)),
  (
    'module_rotator',
    {
      'rotationSeconds': 60,
      'modules': [
        {
          'type': 'home_assistant',
          'config': {
            'entities': [
              {'entityId': 'sensor.schlafzimmer', 'icon': 'auto', 'displayType': 'medium'},
              {'entityId': 'sensor.wohnzimmer', 'icon': 'auto', 'displayType': 'medium'},
              {'entityId': 'sensor.kueche', 'icon': 'auto', 'displayType': 'medium'},
            ],
          },
        },
      ],
    },
    (0, 13, 24, 5),
    (12, 3, 12, 5),
  ),
  ('daily_brief', {}, (0, 18, 24, 7), (12, 8, 12, 11)),
  ('calendar', {'viewMode': 'day_cards', 'daysToShow': 4, 'maxItems': 6}, (0, 34, 24, 14), (0, 11, 12, 13)),
];

class _Home extends HANotifier {
  _Home() : super(open: (_) => throw StateError('A picture asks nobody.')) {
    state = HAStates(link: HALink.live, entities: {
      for (final (id, name, value) in const [('schlafzimmer', 'Schlafzimmer', '18.4'), ('wohnzimmer', 'Wohnzimmer', '21.6'), ('kueche', 'Küche', '20.9')])
        'sensor.$id': HAEntity(
          entityId: 'sensor.$id',
          state: value,
          friendlyName: name,
          attributes: const {'unit_of_measurement': '°C', 'device_class': 'temperature'},
        ),
    });
  }
}

final _weather = WeatherData(
  temp: -2,
  feelsLike: -5,
  condition: 'Snow',
  icon: '13d',
  locationLabel: 'Tannenried',
  visualKind: 'snow',
  forecast: [
    for (final (i, (low, high, kind)) in const [
      (-4.0, 0.0, 'snow'),
      (-6.0, -1.0, 'partly_cloudy'),
      (-7.0, -2.0, 'clear'),
      (-3.0, 1.0, 'cloudy'),
      (-2.0, 2.0, 'snow'),
    ].indexed)
      WeatherForecastItem(date: DateTime(2026, 12, 24 + i), minTemp: low, maxTemp: high, icon: '', visualKind: kind),
  ],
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
