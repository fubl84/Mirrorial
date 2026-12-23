/// Draws the look "paper lantern" on a mirror like the owner's. Not a test: the name keeps it out of `flutter test`.
///
/// SHOTS=/some/folder flutter test test/festive/paper_lantern_pictures.dart
/// With FILM=1 it also makes a film of ten seconds, which needs ffmpeg.
library;

import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/looks/paper_lantern/paper_lantern.dart';
import 'package:mirrorial_display/main.dart';
import 'package:mirrorial_display/services/backend_client.dart';
import 'package:mirrorial_display/services/calendar_service.dart';
import 'package:mirrorial_display/services/config_service.dart';
import 'package:mirrorial_display/services/context_service.dart';
import 'package:mirrorial_display/services/ha_service.dart';
import 'package:mirrorial_display/services/weather_service.dart';
import 'package:mirrorial_display/widgets/flex_grid.dart';

import '../support/display.dart';

final _folder = Platform.environment['SHOTS'] ?? '${Directory.systemTemp.path}/paper_lantern';

/// The places of the look on a mirror of 1080 x 1920: the lower eighth, and 56 pixels at the clock.
const _sceneHeight = 240.0;
const _stringHeight = 56.0;
final _now = DateTime(2026, 12, 23, 7);

void main() {
  setUpAll(() async {
    await prepareDisplay();
    final sdk = File(Platform.resolvedExecutable).parent.parent.parent.parent;
    final icons = File('${sdk.path}/artifacts/material_fonts/MaterialIcons-Regular.otf').readAsBytesSync();
    await (FontLoader('MaterialIcons')..addFont(Future.value(ByteData.sublistView(icons)))).load();
    Directory(_folder).createSync(recursive: true);
  });

  for (final (name, size) in const [('strip', Size(1080, _sceneHeight)), ('strip_wide', Size(1920, 1080 / 8))]) {
    test(name, () async {
      final scene = WinterScene();
      await _save('$name.png', await _draw(size, (canvas) => scene.paint(canvas, size, 3)));
      scene.dispose();
    });
  }

  test('details', () async {
    const scale = 4.0;
    final scene = WinterScene();
    final string = LightString();
    final snow = Snowfall();
    const size = Size(1080 * scale, _sceneHeight * scale);
    final large = await _draw(size, (canvas) => scene.paint(canvas, size, 3));
    for (final (name, place) in const [
      ('detail_tree', Rect.fromLTWH(620, 0, 200, 240)),
      ('detail_snowman', Rect.fromLTWH(450, 60, 200, 180)),
      ('detail_village', Rect.fromLTWH(0, 40, 380, 200)),
      ('detail_right', Rect.fromLTWH(800, 40, 280, 200)),
    ]) {
      await _save('$name.png', await _cut(large, Rect.fromLTRB(place.left * scale, place.top * scale, place.right * scale, place.bottom * scale)));
    }
    await _save('string.png', await _draw(const Size(1080, 90), (canvas) => string.paint(canvas, const Size(1080, _stringHeight), 2)));
    final near = await _draw(const Size(1080, 90), (canvas) => string.paint(canvas, const Size(1080, _stringHeight), 2));
    await _save(
      'detail_string.png',
      await _draw(const Size(1200, 360), (canvas) {
        canvas.drawImageRect(near, const Rect.fromLTWH(150, 0, 300, 90), const Rect.fromLTWH(0, 0, 1200, 360), Paint()..filterQuality = FilterQuality.none);
      }),
    );
    await _save('snow.png', await _draw(const Size(1080, 1920), (canvas) => snow.paint(canvas, const Size(1080, 1920), 3)));
    scene.dispose();
    string.dispose();
    snow.dispose();
  });

  _mirror('portrait', const Size(1080, 1920), _portrait);
  _mirror('landscape', const Size(1920, 1080), _landscape);
}

void _mirror(String name, Size size, List<Map<String, dynamic>> modules) {
  testMirror('mirror $name', (tester) async {
    final seconds = ValueNotifier(0.0);
    final key = GlobalKey();
    final look = (string: LightString(), snow: Snowfall(), scene: WinterScene());
    await _pump(tester, key, size, modules, look, seconds);
    final film = Platform.environment['FILM'] != null && name == 'portrait';
    await tester.runAsync(() async {
      Future<ui.Image> shot() => (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage();
      for (final (index, second) in const [2.0, 5.5, 9.0].indexed) {
        seconds.value = second;
        tester.binding.scheduleFrame();
        await tester.pump();
        await _save('${name}_${index + 1}.png', await shot());
      }
      if (film) {
        await _film('paper_lantern.mp4', size, 20, 200, (index) async {
          seconds.value = index / 20;
          await tester.pump();
          return shot();
        });
      }
    });
    look.string.dispose();
    look.snow.dispose();
    look.scene.dispose();
  });
}

typedef _Look = ({LightString string, Snowfall snow, WinterScene scene});

Future<void> _pump(
  WidgetTester tester,
  GlobalKey key,
  Size size,
  List<Map<String, dynamic>> modules,
  _Look look,
  ValueNotifier<double> seconds,
) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final config = <String, dynamic>{
    'system': {'displayLocale': 'de', 'timeFormat': '24h'},
    'theme': {'accentColor': '#b58ec7'},
    'gridLayout': {'columns': 24, 'rows': 48, 'gap': 16, 'modules': modules},
  };
  final container = ProviderContainer(overrides: [
    configStreamProvider.overrideWith((ref) => Stream.value(config)),
    backendClientProvider.overrideWithValue(BackendClient(client: FakeBackend(card: _card, events: _events).client, token: '')),
    briefClockProvider.overrideWithValue(() => _now),
    calendarNowProvider.overrideWith((ref) => Stream.value(_now)),
    weatherProvider.overrideWith((ref) => Stream.value(_weather)),
    haProvider.overrideWith((ref) => _Home(ref)),
  ]);
  addTearDown(container.dispose);
  Widget layer(void Function(Canvas canvas, Size size, double seconds) paint) =>
      RepaintBoundary(child: CustomPaint(painter: _Layer(paint, seconds), size: Size.infinite));
  await tester.pumpWidget(UncontrolledProviderScope(
    container: container,
    child: MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: buildDisplayTheme(config['theme'] as Map),
      home: RepaintBoundary(
        key: key,
        child: Scaffold(
          body: Stack(children: [
            Positioned.fill(child: layer(look.snow.paint)),
            const FlexGrid(),
            Positioned(left: 0, right: 0, bottom: 0, height: size.height / 8, child: layer(look.scene.paint)),
            Positioned(left: 0, right: 0, top: 0, height: _stringHeight, child: layer(look.string.paint)),
          ]),
        ),
      ),
    ),
  ));
  for (var index = 0; index < 4; index++) {
    await tester.pump(const Duration(milliseconds: 400));
  }
}

class _Layer extends CustomPainter {
  final void Function(Canvas canvas, Size size, double seconds) draw;
  final ValueNotifier<double> seconds;

  _Layer(this.draw, this.seconds) : super(repaint: seconds);

  @override
  void paint(Canvas canvas, Size size) => draw(canvas, size, seconds.value);

  @override
  bool shouldRepaint(_Layer old) => false;
}

Future<ui.Image> _draw(Size size, void Function(Canvas canvas) draw) async {
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder)..drawColor(const Color(0xFF000000), BlendMode.src);
  draw(canvas);
  return recorder.endRecording().toImage(size.width.round(), size.height.round());
}

Future<ui.Image> _cut(ui.Image image, Rect place) =>
    _draw(place.size, (canvas) => canvas.drawImageRect(image, place, Offset.zero & place.size, Paint()));

Future<void> _save(String name, ui.Image image) async {
  final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
  File('$_folder/$name').writeAsBytesSync(bytes!.buffer.asUint8List());
}

Future<void> _film(String name, Size size, int perSecond, int count, Future<ui.Image> Function(int index) picture) async {
  final ffmpeg = await Process.start('ffmpeg', [
    ...['-y', '-loglevel', 'error', '-threads', '4', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '${size.width.round()}x${size.height.round()}'],
    ...['-r', '$perSecond', '-i', '-', '-vf', 'scale=iw/2:ih/2:flags=area', '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p'],
    ...['-movflags', '+faststart', '$_folder/$name'],
  ]);
  ffmpeg.stderr.listen(stderr.add);
  ffmpeg.stdout.drain<void>();
  for (var index = 0; index < count; index++) {
    final image = await picture(index);
    ffmpeg.stdin.add((await image.toByteData())!.buffer.asUint8List());
    await ffmpeg.stdin.flush();
    image.dispose();
  }
  await ffmpeg.stdin.close();
  expect(await ffmpeg.exitCode, 0);
}

Map<String, dynamic> _place(String type, int x, int y, int w, int h, {String align = 'stretch', Map<String, dynamic> config = const {}}) =>
    {'type': type, 'x': x, 'y': y, 'w': w, 'h': h, 'align': align, 'config': config};

const _rotator = {
  'modules': [
    {
      'type': 'home_assistant',
      'config': {
        'enabled': true,
        'entityCards': [
          {'entityId': 'sensor.wohnzimmer', 'displayType': 'small'},
          {'entityId': 'sensor.schlafzimmer', 'displayType': 'small'},
          {'entityId': 'sensor.kinderzimmer', 'displayType': 'small'},
          {'entityId': 'sensor.bad', 'displayType': 'small'},
        ],
      },
    },
  ],
};

/// The owner's layout. The calendar ends above the scene, as it does during the season.
final _portrait = [
  _place('clock', 0, 0, 24, 4, align: 'center'),
  _place('weather', 0, 4, 24, 8),
  _place('module_rotator', 0, 13, 24, 5, config: _rotator),
  _place('daily_brief', 0, 18, 24, 7),
  _place('calendar', 0, 34, 24, 8, config: const {'maxEvents': 5}),
];

final _landscape = [
  _place('clock', 0, 0, 24, 7, align: 'center'),
  _place('weather', 0, 8, 12, 16),
  _place('daily_brief', 0, 25, 12, 15),
  _place('calendar', 13, 8, 11, 32, config: const {'maxEvents': 6}),
];

final _card = cardOf(const [
  '> 10:00 Mia: Schwimmen / Badesachen und Handtuch mitnehmen',
  '15:30 Ben: Geige / Noten einpacken',
  'Abend Plätzchen backen bei Oma Ilse',
], until: _now.add(const Duration(hours: 6)));

final _events = [
  for (final (index, (day, hour, title)) in const [
    (23, 10, 'Mia: Schwimmen'),
    (23, 15, 'Ben: Geige'),
    (24, 16, 'Krippenspiel in der Lindenkirche'),
    (25, 12, 'Essen bei Oma Ilse'),
    (26, 14, 'Spaziergang mit Familie Brandt'),
    (27, 18, 'Jonas: Kino'),
  ].indexed)
    {
      'id': '$index',
      'title': title,
      'start': '2026-12-${day}T${hour.toString().padLeft(2, '0')}:00:00',
      'end': '2026-12-${day}T${(hour + 1).toString().padLeft(2, '0')}:00:00',
    },
];

final _weather = WeatherData(
  temp: 1,
  feelsLike: -3,
  condition: 'Snow',
  icon: '13d',
  locationLabel: 'Lindental',
  visualKind: 'snow',
  forecast: [
    for (final (index, (low, high, kind)) in const [(-2.0, 2.0, 'snow'), (-4.0, 1.0, 'partly-cloudy'), (-3.0, 3.0, 'cloudy'), (0.0, 4.0, 'rain')].indexed)
      WeatherForecastItem(date: DateTime(2026, 12, 24 + index), minTemp: low, maxTemp: high, icon: '13d', visualKind: kind),
  ],
);

class _Home extends HANotifier {
  _Home(super.ref) {
    state = {
      for (final (id, name, value) in const [
        ('wohnzimmer', 'Wohnzimmer', '21.4'),
        ('schlafzimmer', 'Schlafzimmer', '18.2'),
        ('kinderzimmer', 'Kinderzimmer', '20.6'),
        ('bad', 'Bad', '22.1'),
      ])
        'sensor.$id': HAEntity(
          entityId: 'sensor.$id',
          state: value,
          friendlyName: name,
          attributes: const {'unit_of_measurement': '°C', 'device_class': 'temperature'},
        ),
    };
  }
}
