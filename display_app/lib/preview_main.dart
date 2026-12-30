/// The mirror as a picture in the settings page: the same app as on the wall, in a frame of that page. The page says what to
/// show and answers what the app asks, see remote_ui/src/mirror/bridge.js. The frame has no token and talks to nobody else.
library;

import 'dart:async';
import 'dart:convert';
import 'dart:js_interop';
import 'dart:ui_web' as ui_web;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:http/http.dart' as http;
import 'package:intl/date_symbol_data_local.dart';
import 'package:web/web.dart' as web;

import 'layout/layout_helpers.dart';
import 'main.dart';
import 'services/backend_client.dart';
import 'services/config_service.dart';
import 'services/day_scene.dart';
import 'services/ha_service.dart';
import 'services/notes_service.dart';
import 'services/travel_time_service.dart';
import 'widgets/flex_grid.dart';

/// What the page wants to see: a mirror of [size], and of it the part [cut]. Both are in points of the mirror.
typedef _Picture = ({Map<String, dynamic> config, Size size, Rect cut});

const _untilTheFirstOne = (config: <String, dynamic>{}, size: Size(1080, 1920), cut: Rect.fromLTWH(0, 0, 1080, 1920));

final _picture = ValueNotifier<_Picture>(_untilTheFirstOne);
final _configs = StreamController<Map<String, dynamic>>(sync: true);
final _noteNews = StreamController<int>.broadcast();
int _noteChanges = 0;
final _mirror = GlobalKey();
final _questions = _PageClient();

Future<void> main() async {
  // Otherwise the frame puts entries of its own into the history, and the Back button of the page seems to do nothing.
  ui_web.urlStrategy = null;
  WidgetsFlutterBinding.ensureInitialized();
  GoogleFonts.config.allowRuntimeFetching = false;
  await initializeDateFormatting('en');
  await initializeDateFormatting('de');
  web.window.addEventListener('message', _onMessage.toJS);
  runApp(
    ProviderScope(
      overrides: [
        configStreamProvider.overrideWith((ref) => _configs.stream),
        clockIsSureProvider.overrideWithValue(() => true),
        noteNewsProvider.overrideWith((ref) => _noteNews.stream),
        // The client below has its own limit. This one would also count the time in which nobody looks at the page.
        backendClientProvider.overrideWithValue(BackendClient(client: _questions, token: '', timeout: const Duration(days: 1))),
        haProvider.overrideWith((ref) {
          final states = _StatesFromPage(ref.watch(backendClientProvider));
          ref.listen(configStreamProvider, (_, config) => states.show(_tilesOf(config.valueOrNull ?? const {})), fireImmediately: true);
          return states;
        }),
      ],
      child: const _Frame(),
    ),
  );
  WidgetsBinding.instance.addPostFrameCallback((_) {
    _tell({'type': 'ready'});
    WidgetsBinding.instance.addPersistentFrameCallback((_) => WidgetsBinding.instance.addPostFrameCallback((_) => _tellWhereThingsAre()));
  });
}

class _Frame extends StatelessWidget {
  const _Frame();

  @override
  Widget build(BuildContext context) => ValueListenableBuilder(
        valueListenable: _picture,
        builder: (context, picture, app) => FittedBox(
          clipBehavior: Clip.hardEdge,
          child: SizedBox.fromSize(
            size: picture.cut.size,
            child: OverflowBox(
              alignment: Alignment.topLeft,
              minWidth: picture.size.width,
              maxWidth: picture.size.width,
              minHeight: picture.size.height,
              maxHeight: picture.size.height,
              child: Transform.translate(
                offset: -picture.cut.topLeft,
                child: MediaQuery(data: MediaQueryData(size: picture.size), child: app!),
              ),
            ),
          ),
        ),
        child: KeyedSubtree(key: _mirror, child: const MirrorialApp()),
      );
}

void _tell(Map<String, Object?> message) =>
    web.window.parent!.postMessage({'from': 'mirror', ...message}.jsify(), web.window.location.origin.toJS);

void _onMessage(web.MessageEvent event) {
  if (event.origin != web.window.location.origin || event.source != web.window.parent) {
    return;
  }
  final data = event.data.dartify();
  if (data is! Map || data['to'] != 'mirror') {
    return;
  }
  // The app gets the same types as on the wall, where it reads the settings from a file.
  final message = jsonDecode(jsonEncode(data));
  switch (message) {
    case {'type': 'show', 'seq': final seq, 'width': final num width, 'height': final num height, 'config': final Map<String, dynamic> config}:
      final size = Size(width.toDouble(), height.toDouble());
      _show(seq, (config: config, size: size, cut: _readRect(message['cut']) ?? Offset.zero & size));
    case {'type': 'notes'}:
      _noteNews.add(_noteChanges += 1);
    case {'type': 'answer', 'id': final int id, 'status': final int status}:
      _questions.onAnswer(id, status, message['body']);
  }
}

Rect? _readRect(Object? json) => switch (json) {
      {'x': final num x, 'y': final num y, 'w': final num w, 'h': final num h} =>
        Rect.fromLTWH(x.toDouble(), y.toDouble(), w.toDouble(), h.toDouble()),
      _ => null,
    };

Object? _drawing; // the picture that the page waits for
List<Rect> _told = const [];

void _show(Object? seq, _Picture picture) {
  _picture.value = picture;
  _configs.add(picture.config);
  _drawing = seq;
  WidgetsBinding.instance.scheduleFrame();
}

/// After each frame. A party, or the landscape at Christmas, comes some time after the settings and moves everything.
void _tellWhereThingsAre() {
  final rects = _drawnRects();
  final seq = _drawing;
  if (seq == null && listEquals(rects, _told)) {
    return;
  }
  _drawing = null;
  _told = rects;
  _tell({'type': seq == null ? 'moved' : 'shown', if (seq != null) 'seq': seq, 'rects': _named(rects)});
}

/// Where the parts really are, and not where the settings want them.
List<Rect> _drawnRects() {
  final mirror = _mirror.currentContext!.findRenderObject();
  final rects = <Rect>[];
  void visit(Element element, {required bool isInGrid}) {
    if (isInGrid && element.widget is Positioned) {
      final box = element.renderObject! as RenderBox;
      rects.add(box.localToGlobal(Offset.zero, ancestor: mirror) & box.size);
      return;
    }
    element.visitChildren((child) => visit(child, isInGrid: isInGrid || element.widget is FlexGrid));
  }

  visit(_mirror.currentContext! as Element, isInGrid: false);
  return rects;
}

List<Map<String, Object>> _named(List<Rect> rects) {
  final (:config, :size, cut: _) = _picture.value;
  if (rects.isEmpty) {
    return const []; // also for settings that the display cannot draw, and that cannot be read here either
  }
  final parts = normalizeGridLayout(config, orientation: size.width > size.height ? 'landscape' : 'portrait')['modules'] as List;
  return [
    for (final (index, rect) in rects.indexed)
      {'id': parts[index]['id'] as String, 'x': rect.left, 'y': rect.top, 'w': rect.width, 'h': rect.height},
  ];
}

/// Asks the page instead of the network. The page has the access token and decides what may be asked.
class _PageClient extends http.BaseClient {
  static const _patience = Duration(seconds: 10);

  final _waiting = <int, Completer<http.StreamedResponse>>{};
  int _lastId = 0;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final body = request is http.Request ? request.body : '';
    if (request.url.path == '/api/display/travel-time') {
      // Each letter of an address that is being typed makes other ways of them, and some services charge for every question.
      await Future<void>.delayed(const Duration(seconds: 1));
    }
    while (web.document.hidden) {
      // document.onVisibilityChange of the package listens to an old name of the event.
      await const web.EventStreamProvider<web.Event>('visibilitychange').forTarget(web.document).first;
    }
    if (request.url.path == '/api/display/travel-time' && !_waysOf(_picture.value.config).contains(body)) {
      throw http.ClientException('These ways are not in the picture any more.');
    }
    final id = _lastId += 1;
    final answer = _waiting[id] = Completer();
    _tell({
      'type': 'ask',
      'id': id,
      'method': request.method,
      'path': '${request.url.path}${request.url.hasQuery ? '?${request.url.query}' : ''}',
      'body': body.isEmpty ? null : jsonDecode(body),
    });
    try {
      return await answer.future.timeout(_patience);
    } on TimeoutException {
      throw http.ClientException('The page does not answer.');
    } finally {
      _waiting.remove(id);
    }
  }

  /// [status] is 0 when the page has got no answer itself.
  void onAnswer(int id, int status, Object? body) => status == 0
      ? _waiting[id]?.completeError(http.ClientException('The mirror does not answer.'))
      : _waiting[id]?.complete(http.StreamedResponse(Stream.value(utf8.encode(jsonEncode(body))), status));
}

Iterable<Map<String, dynamic>> _configsOf(Map<String, dynamic> config, String type) =>
    getAllModules(config).where((module) => module['type'] == type).map((module) => module['config'] as Map<String, dynamic>);

/// The bodies with which the app asks for its ways.
Iterable<String> _waysOf(Map<String, dynamic> config) => _configsOf(config, 'travel_time').map(travelQuestionOf);

/// Also what the house checks look at.
Set<String> _tilesOf(Map<String, dynamic> config) =>
    {for (final type in haModuleTypes) for (final settings in _configsOf(config, type)) ...parseConfiguredHAEntities(settings).map((tile) => tile.entityId)};

/// On the wall the display talks to Home Assistant itself, with the token. A browser does not get the token, so here the
/// values come through the page.
class _StatesFromPage extends HANotifier {
  final BackendClient _backend;
  Set<String> _tiles = const {};
  DateTime? _answeredAt;
  Timer? _next;

  _StatesFromPage(this._backend) : super(open: (_) => throw UnsupportedError('Only the wall talks to Home Assistant.'));

  void show(Set<String> tiles) {
    if (!setEquals(tiles, _tiles)) {
      _tiles = tiles;
      _ask();
    }
  }

  Future<void> _ask() async {
    _next?.cancel();
    final tiles = _tiles;
    if (tiles.isEmpty) {
      return;
    }
    HAStates states;
    try {
      final answer = await _backend.getJson('', '/api/ha/entities', query: {'ids': tiles.join(',')});
      _answeredAt = DateTime.now();
      states = HAStates(link: HALink.live, asked: tiles, entities: {
        for (final thing in (answer['entities'] as List).cast<Map>().where((thing) => tiles.contains(thing['id'])))
          thing['id'] as String: HAEntity(
            entityId: thing['id'] as String,
            state: '${thing['state']}',
            friendlyName: '${thing['name']}',
            attributes: {'unit_of_measurement': thing['unit'] ?? '', 'device_class': thing['deviceClass'] ?? ''},
          ),
      });
    } catch (error) {
      final isMissing = error is BackendException && error.statusCode == 400; // there is no address or no key yet
      states = isMissing
          ? const HAStates(link: HALink.missing)
          : HAStates(entities: state.entities, asked: state.asked, stale: state.entities.isEmpty ? null : StaleInfo(_answeredAt));
    }
    if (mounted && identical(tiles, _tiles)) {
      state = states;
      _next = Timer(HANotifier.heartbeat, _ask);
    }
  }

  @override
  void dispose() {
    _next?.cancel();
    super.dispose();
  }
}
