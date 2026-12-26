import 'dart:async';
import 'dart:convert';
import 'dart:io' show HttpClient, WebSocket;
import 'dart:ui' show Color;

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:web_socket_channel/io.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../layout/layout_helpers.dart';
import '../models/ha_tile_colors.dart';
import 'backend_client.dart';
import 'config_service.dart';
import 'polling.dart';

class HAEntity {
  final String entityId;
  final String state;
  final String friendlyName;
  final Map attributes;

  const HAEntity({required this.entityId, required this.state, required this.friendlyName, required this.attributes});

  /// Null for something that is no state of Home Assistant.
  static HAEntity? tryParse(dynamic json) {
    if (json case {'entity_id': final String entityId, 'state': final String state}) {
      final attributes = json['attributes'];
      final name = attributes is Map ? attributes['friendly_name'] : null;
      return HAEntity(
        entityId: entityId,
        state: state,
        friendlyName: name is String && name.trim().isNotEmpty ? name.trim() : entityId,
        attributes: attributes is Map ? attributes : const {},
      );
    }
    return null;
  }

  /// Home Assistant knows the thing, but the thing does not answer or has no value yet.
  bool get isAvailable => state != 'unavailable' && state != 'unknown';
}

enum HATileDisplayType { small, medium, large }

/// One tile as it stands in the settings.
class HAConfiguredEntity {
  final String entityId;
  final String icon;
  final HATileDisplayType displayType;

  /// The name that the family has given the tile. Null for the one from Home Assistant.
  final String? name;

  /// Null for the standard colours.
  final Color? color;

  const HAConfiguredEntity({
    required this.entityId,
    this.icon = 'auto',
    this.displayType = HATileDisplayType.medium,
    this.name,
    this.color,
  });

  /// Null for an entry that names nothing. Everything else that is broken falls back to its standard.
  static HAConfiguredEntity? tryParse(dynamic entry) {
    if (entry is! Map) {
      final entityId = _readText(entry);
      return entityId == null ? null : HAConfiguredEntity(entityId: entityId);
    }
    final entityId = _readText(entry['entityId'] ?? entry['id']);
    if (entityId == null) {
      return null;
    }
    return HAConfiguredEntity(
      entityId: entityId,
      icon: _readText(entry['icon']) ?? 'auto',
      displayType: switch (_readText(entry['displayType'])?.toLowerCase()) {
        'small' => HATileDisplayType.small,
        'large' => HATileDisplayType.large,
        _ => HATileDisplayType.medium,
      },
      name: _readText(entry['name']),
      color: parseTileColor(entry['color']),
    );
  }
}

String? _readText(dynamic value) => value is String && value.trim().isNotEmpty ? value.trim() : null;

/// The things of a part: its tiles, also as they were stored before, or what a house check looks at.
List<HAConfiguredEntity> parseConfiguredHAEntities(Map? config) {
  final lists = [config?['entityCards'], config?['entities'], config?['things']].whereType<List>();
  final source = lists.firstWhere((list) => list.isNotEmpty, orElse: () => const []);
  return source.map(HAConfiguredEntity.tryParse).nonNulls.toList();
}

/// The kinds of parts that show something from Home Assistant.
const haModuleTypes = {'home_assistant', 'house_check'};

/// Where Home Assistant is, and which of its things the mirror shows.
typedef HASettings = ({Uri socket, String token, Set<String> entityIds});

/// Null when Home Assistant is switched off or not set up. All its parts on the mirror share one connection.
HASettings? readHASettings(Map<String, dynamic> config) {
  final parts = getAllModules(config)
      .where((module) => haModuleTypes.contains(module['type']))
      .map((module) => module['config'])
      .whereType<Map>()
      .where((settings) => settings['enabled'] != false)
      .toList();
  for (final settings in parts) {
    final token = _readText(settings['token']);
    final url = Uri.tryParse(_readText(settings['url'])?.replaceFirst(RegExp(r'/+$'), '') ?? '');
    if (token != null && url != null && (url.isScheme('http') || url.isScheme('https')) && url.host.isNotEmpty) {
      return (
        socket: url.replace(scheme: url.isScheme('https') ? 'wss' : 'ws', path: '${url.path}/api/websocket'),
        token: token,
        entityIds: {for (final part in parts) for (final entity in parseConfiguredHAEntities(part)) entity.entityId},
      );
    }
  }
  return null;
}

enum HALink {
  /// Nobody has set up Home Assistant, or everything that shows it is off.
  missing,

  /// No answer yet, or the connection is lost and will be tried again.
  waiting,
  live,

  /// Home Assistant does not accept the token. Only new settings help.
  refused,
}

class HAStates {
  final Map<String, HAEntity> entities;
  final HALink link;

  /// What the last full answer was about. A thing that is in here and not in [entities] is gone from Home Assistant. One that is
  /// in neither is new in the settings, and nobody has asked for it yet.
  final Set<String> asked;

  /// Set while [entities] are from before the connection was lost.
  final StaleInfo? stale;

  const HAStates({this.entities = const {}, this.link = HALink.waiting, this.asked = const {}, this.stale});
}

/// Keeps a connection to Home Assistant, and the last states of the things that the mirror shows. A lost connection is tried
/// again after 2 seconds, then after 4, 8 and so on up to a minute. Meanwhile the old states stay, marked as old.
class HANotifier extends StateNotifier<HAStates> {
  /// Home Assistant is asked for a sign of life this often. A connection that stays silent until the next time is lost: a
  /// machine without power or network does not say goodbye.
  static const heartbeat = Duration(seconds: 30);

  final WebSocketChannel Function(Uri) _open;
  final DateTime Function() _now;
  final _tries = PollTracker(staleAfter: Duration.zero, firstRetry: const Duration(seconds: 2), maxBackoff: const Duration(minutes: 1));

  HASettings? _settings;
  WebSocketChannel? _channel;
  StreamSubscription? _messages;
  Timer? _timer; // the next heartbeat, or the next try
  bool _isSilent = false;
  int _lastId = 0;

  HANotifier({required WebSocketChannel Function(Uri) open, DateTime Function() now = DateTime.now})
      : _open = open,
        _now = now,
        super(const HAStates());

  void use(HASettings? settings) {
    final before = _settings;
    _settings = settings;
    if (settings != null && settings.socket == before?.socket && settings.token == before?.token) {
      if (state.link == HALink.live && !setEquals(settings.entityIds, before?.entityIds)) {
        _ask('get_states');
      }
      return;
    }
    _hangUp();
    state = HAStates(link: settings == null ? HALink.missing : HALink.waiting);
    if (settings != null) {
      _connect(settings);
    }
  }

  void _connect(HASettings settings) {
    final channel = _open(settings.socket);
    channel.ready.ignore(); // the stream ends with the same error
    _channel = channel;
    _messages = channel.stream.listen(_onMessage, onError: (_) => _onLost(), onDone: _onLost, cancelOnError: true);
    _isSilent = true;
    _timer = Timer.periodic(heartbeat, (_) {
      if (_isSilent) {
        _onLost();
        return;
      }
      _isSilent = true;
      if (state.link == HALink.live) {
        _ask('ping');
      }
    });
  }

  void _hangUp() {
    _timer?.cancel();
    _messages?.cancel();
    _channel?.sink.close();
    _channel = null;
  }

  void _onLost() {
    _hangUp();
    _tries.recordFailure(_now());
    state = HAStates(entities: state.entities, stale: state.entities.isEmpty ? null : _tries.staleInfo(_now()));
    _timer = Timer(_tries.nextDelay(Duration.zero), () => _connect(_settings!));
  }

  void _send(Map<String, dynamic> message) => _channel?.sink.add(jsonEncode(message));

  void _ask(String type, [Map<String, dynamic> more = const {}]) => _send({'id': _lastId += 1, 'type': type, ...more});

  void _onMessage(dynamic text) {
    final settings = _settings!;
    final Object? message;
    try {
      message = jsonDecode(text as String);
    } catch (_) {
      return;
    }
    _isSilent = false;
    switch (message) {
      case {'type': 'auth_required'}:
        _send({'type': 'auth', 'access_token': settings.token});
      case {'type': 'auth_invalid'}:
        // Each further try would count as a failed login, and Home Assistant can lock the mirror out for those.
        _hangUp();
        state = const HAStates(link: HALink.refused);
      case {'type': 'auth_ok'}:
        _ask('subscribe_events', {'event_type': 'state_changed'});
        _ask('get_states');
      case {'type': 'result', 'result': final List states}:
        final entities = states.map(HAEntity.tryParse).nonNulls.where((entity) => settings.entityIds.contains(entity.entityId));
        state = HAStates(link: HALink.live, asked: settings.entityIds, entities: {for (final entity in entities) entity.entityId: entity});
      case {'type': 'event', 'event': {'data': {'entity_id': final String entityId, 'new_state': final newState}}}
          when settings.entityIds.contains(entityId):
        final entity = HAEntity.tryParse(newState);
        final entities = {...state.entities};
        entity == null ? entities.remove(entityId) : entities[entityId] = entity;
        state = HAStates(link: state.link, asked: state.asked, entities: entities, stale: state.stale);
    }
    if (state.link == HALink.live) {
      _tries.recordSuccess(_now());
    }
  }

  @override
  void dispose() {
    _hangUp();
    super.dispose();
  }
}

/// Opens a connection, and gives up when nobody has answered after [patience]. [WebSocketChannel.connect] never does: every
/// try would leave an open socket behind while Home Assistant hangs, until the display has no more of them.
WebSocketChannel openHASocket(Uri uri, {Duration patience = HANotifier.heartbeat}) {
  final client = HttpClient();
  return IOWebSocketChannel(
    WebSocket.connect('$uri', customClient: client).timeout(patience).whenComplete(() => client.close(force: true)),
  );
}

/// How the display opens a connection to Home Assistant. Tests set it.
final haSocketProvider = Provider<WebSocketChannel Function(Uri)>((ref) => openHASocket);

final haProvider = StateNotifierProvider<HANotifier, HAStates>((ref) {
  final notifier = HANotifier(open: ref.watch(haSocketProvider));
  // Listening and not watching: the connection stays when other settings of the mirror change.
  ref.listen(configStreamProvider, (_, config) {
    if (config.valueOrNull case final settings?) {
      notifier.use(readHASettings(settings));
    }
  }, fireImmediately: true);
  return notifier;
});
