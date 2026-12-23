import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/looks/night_village/night_village.dart';
import 'package:mirrorial_display/main.dart';
import 'package:mirrorial_display/services/backend_client.dart';
import 'package:mirrorial_display/services/calendar_service.dart';
import 'package:mirrorial_display/services/config_service.dart';
import 'package:mirrorial_display/services/context_service.dart';
import 'package:mirrorial_display/services/ha_service.dart';
import 'package:mirrorial_display/services/weather_service.dart';
import 'package:mirrorial_display/widgets/flex_grid.dart';

import '../../support/display.dart';

/// The place of the scene. The foundation will decide this; for the pictures it is a little over a tenth of the height.
double sceneHeight(Size mirror) => mirror.height > mirror.width ? 240 : 210;

final _now = DateTime(2026, 12, 23, 15, 40);

/// The owner's layout with invented contents. The calendar is shorter, so that the scene has its own room.
Map<String, dynamic> festiveConfig({required bool portrait}) => {
      'system': {'displayLocale': 'de'},
      'theme': {'primaryColor': '#FFFFFF', 'secondaryColor': '#9A9AA6', 'accentColor': '#b58ec7', 'fontSizeBase': 16},
      'gridLayout': {
        'columns': 24,
        'rows': portrait ? 48 : 24,
        'gap': 16,
        'modules': [
          for (final (type, config, tall, wide) in _modules)
            if ((portrait ? tall : wide) case (final x, final y, final w, final h))
              {'type': type, 'x': x, 'y': y, 'w': w, 'h': h, 'align': type == 'clock' ? 'center' : 'stretch', 'config': config},
        ],
      },
    };

const _modules = <(String, Map<String, dynamic>, (int, int, int, int), (int, int, int, int))>[
  ('clock', {}, (0, 0, 24, 4), (0, 0, 24, 3)),
  ('weather', {'forecastDays': 5}, (0, 4, 24, 8), (0, 3, 12, 8)),
  (
    'module_rotator',
    {
      'rotationSeconds': 60,
      'modules': [
        {'type': 'home_assistant', 'config': _home}
      ]
    },
    (0, 13, 24, 5),
    (12, 3, 12, 5)
  ),
  ('daily_brief', {}, (0, 18, 24, 7), (12, 8, 12, 11)),
  ('calendar', {'viewMode': 'day_cards', 'daysToShow': 4, 'maxItems': 6}, (0, 34, 24, 8), (0, 11, 12, 8)),
];

const _home = {
  'entities': [
    {'entityId': 'sensor.schlafzimmer', 'icon': 'auto', 'displayType': 'medium'},
    {'entityId': 'sensor.wohnzimmer', 'icon': 'auto', 'displayType': 'medium'},
    {'entityId': 'sensor.kueche', 'icon': 'auto', 'displayType': 'medium'},
  ],
};

class _Home extends HANotifier {
  _Home(super.ref) {
    state = {
      for (final (id, name, value) in const [
        ('schlafzimmer', 'Schlafzimmer', '18.4'),
        ('wohnzimmer', 'Wohnzimmer', '21.6'),
        ('kueche', 'Küche', '20.9')
      ])
        'sensor.$id': HAEntity(
            entityId: 'sensor.$id',
            state: value,
            friendlyName: name,
            attributes: const {'unit_of_measurement': '°C', 'device_class': 'temperature'}),
    };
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
      (-2.0, 2.0, 'snow')
    ].indexed)
      WeatherForecastItem(date: _now.add(Duration(days: i)), minTemp: low, maxTemp: high, icon: '', visualKind: kind),
  ],
);

final _events = [
  for (final (day, from, to, title) in const [
    (23, 16, 18, 'Mia: Probe'),
    (23, 19, 21, 'Baum schmücken'),
    (24, 17, 18, 'Krippenspiel'),
    (24, 19, 22, 'Raclette'),
    (25, 12, 14, 'Gans bei Oma'),
    (26, 11, 13, 'Winterwald'),
  ])
    {'id': title, 'title': title, 'start': '2026-12-${day}T$from:00:00', 'end': '2026-12-${day}T$to:00:00'},
];

/// The icons of the modules. Tests know only the fonts that they load themselves.
Future<void> loadIcons() async {
  final flutter = File(Platform.resolvedExecutable).parent.parent.parent.parent.path;
  final candidates = [
    '${Platform.environment['FLUTTER_ROOT']}/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf',
    '$flutter/artifacts/material_fonts/MaterialIcons-Regular.otf',
  ];
  final font = candidates.map(File.new).where((file) => file.existsSync()).firstOrNull;
  if (font == null) return;
  await (FontLoader('MaterialIcons')..addFont(font.readAsBytes().then((bytes) => ByteData.sublistView(bytes)))).load();
}

/// The seconds of the night. Everything festive on the mirror follows this one clock.
class FestiveClock extends ValueNotifier<double> {
  FestiveClock(super.value);
}

/// Shows the mirror with this look on it: the scene at the bottom, the snow in front of it and behind the words, the string
/// at the clock.
Future<GlobalKey> pumpFestiveMirror(WidgetTester tester, Size size, FestiveClock clock, {bool festive = true}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final config = festiveConfig(portrait: size.height > size.width);
  final backend = FakeBackend(
    card: cardOf(
        ['> 16:30 Mia: Probe für das Krippenspiel / Engelsflügel und Kerze mitnehmen', '19:00 Baum schmücken', 'Morgen 17:00 Krippenspiel'],
        until: _now.add(const Duration(days: 1))),
    events: _events,
  );
  final container = ProviderContainer(overrides: [
    configStreamProvider.overrideWith((ref) => Stream.value(config)),
    backendClientProvider.overrideWithValue(BackendClient(client: backend.client, token: '')),
    briefClockProvider.overrideWithValue(() => _now),
    calendarNowProvider.overrideWith((ref) => Stream.value(_now)),
    weatherProvider.overrideWith((ref) => Stream.value(_weather)),
    haProvider.overrideWith(_Home.new),
  ]);
  addTearDown(container.dispose);
  final string = LightString(), snow = Snowfall(), scene = WinterScene();
  addTearDown(string.dispose);
  addTearDown(snow.dispose);
  addTearDown(scene.dispose);
  Widget layer(void Function(Canvas, Size, double) paint) =>
      Positioned.fill(child: RepaintBoundary(child: CustomPaint(painter: _Layer(clock, paint))));
  final key = GlobalKey();
  await tester.pumpWidget(UncontrolledProviderScope(
    container: container,
    child: RepaintBoundary(
      key: key,
      child: MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: buildDisplayTheme(config['theme'] as Map),
        home: Scaffold(
          body: Stack(children: [
            if (festive) ...[
              Positioned(left: 0, right: 0, bottom: 0, height: sceneHeight(size), child: CustomPaint(painter: _Layer(clock, scene.paint))),
              layer(snow.paint),
            ],
            const FlexGrid(),
            if (festive)
              Positioned(
                  left: 0,
                  right: 0,
                  top: 0,
                  height: size.height > size.width ? LightString.fullHeight : 40,
                  child: CustomPaint(painter: _Layer(clock, string.paint))),
          ]),
        ),
      ),
    ),
  ));
  for (var i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
  return key;
}

class _Layer extends CustomPainter {
  final FestiveClock clock;
  final void Function(Canvas, Size, double) draw;

  _Layer(this.clock, this.draw) : super(repaint: clock);

  @override
  void paint(Canvas canvas, Size size) => draw(canvas, size, clock.value);

  @override
  bool shouldRepaint(_Layer old) => false;
}

ui.Image pictureOf(GlobalKey key, {double pixelRatio = 1}) =>
    (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImageSync(pixelRatio: pixelRatio);
