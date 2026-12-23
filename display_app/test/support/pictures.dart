import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/services/ha_service.dart';
import 'package:mirrorial_display/services/weather_service.dart';

import 'display.dart';

/// Where the tools that draw pictures and films for people put them. Without it they do nothing.
final pictureFolder = Platform.environment['SHOTS'];

/// Lets [time] pass at the pace of the festive layers.
Future<void> passTime(WidgetTester tester, Duration time) async {
  const picture = Duration(microseconds: 1000000 ~/ 15);
  for (var passed = Duration.zero; passed < time; passed += picture) {
    await tester.pump(picture);
  }
}

Future<void> savePicture(WidgetTester tester, String name) async {
  final image = pictureOfGlass(tester);
  await tester.runAsync(() async {
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    File('$pictureFolder/$name.png').writeAsBytesSync(bytes!.buffer.asUint8List());
  });
  image.dispose();
}

/// Fifteen pictures a second, as on the mirror. [filter] is one of ffmpeg, and makes the film half as large.
Future<void> saveFilm(WidgetTester tester, String name, Duration length, {String filter = 'scale=iw/2:ih/2:flags=area'}) async {
  final ffmpeg = (await tester.runAsync(() => Process.start('ffmpeg', [
        ...['-y', '-loglevel', 'error', '-threads', '4', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '1080x1920', '-r', '15', '-i', '-'],
        ...['-vf', filter, '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'],
        '$pictureFolder/$name.mp4',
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
Future<void> loadIcons() async {
  final sdk = File(Platform.resolvedExecutable).parent.parent.parent.parent;
  final font = File('${sdk.path}/artifacts/material_fonts/MaterialIcons-Regular.otf').readAsBytesSync();
  await (FontLoader('MaterialIcons')..addFont(Future.value(ByteData.sublistView(font)))).load();
}

/// A layout like the one of the family.
Map<String, dynamic> familyMirror(Size size, {Map<String, dynamic> festive = const {}, String locale = 'de'}) {
  final isTall = size.height > size.width;
  return {
    'system': {'displayLocale': locale},
    'theme': {'primaryColor': '#FFFFFF', 'secondaryColor': '#9A9AA6', 'accentColor': '#b58ec7', 'fontSizeBase': 16},
    'festive': festive,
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

class FamilyHome extends HANotifier {
  FamilyHome() : super(open: (_) => throw StateError('A picture asks nobody.')) {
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

final winterWeather = WeatherData(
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
