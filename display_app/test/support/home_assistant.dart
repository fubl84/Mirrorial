import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

/// A Home Assistant that speaks as much of its protocol as the display uses.
///
///   home.states['light.hall'] = {'state': 'on', 'attributes': {...}}   what it answers
///   home.change('light.hall', 'off')                                   a new state, sent to the display
///   home.isReachable = false; home.drop()                              the power is gone
///   home.isSilent = true                                               the network is gone: nobody says goodbye
class FakeHome {
  final Map<String, Map<String, dynamic>> states;
  String token = 'good-token';
  bool isReachable = true;
  bool isSilent = false;

  /// Every try of the display to connect, and what it has said since then.
  final List<Uri> tries = [];
  final List<Map<String, dynamic>> heard = [];
  _FakeSocket? _socket;

  FakeHome([Map<String, Map<String, dynamic>>? states]) : states = states ?? {};

  WebSocketChannel open(Uri uri) {
    tries.add(uri);
    final socket = _FakeSocket(_onMessage);
    if (!isReachable) {
      scheduleMicrotask(() => socket.fail());
    } else if (!isSilent) {
      _socket = socket;
      scheduleMicrotask(() => _say({'type': 'auth_required'}));
    }
    return socket;
  }

  void drop() => _socket?.incoming.close();

  void change(String entityId, String? state) {
    if (state == null) {
      states.remove(entityId);
    } else {
      states[entityId] = {...?states[entityId], 'state': state};
    }
    _say({
      'type': 'event',
      'event': {
        'event_type': 'state_changed',
        'data': {'entity_id': entityId, 'new_state': state == null ? null : _stateOf(entityId)},
      },
    });
  }

  void sayRaw(String text) => _socket!.incoming.add(text);

  Map<String, dynamic> _stateOf(String entityId) => {'entity_id': entityId, 'attributes': {}, ...states[entityId]!};

  void _say(Map<String, dynamic> message) {
    if (!isSilent && _socket != null && !_socket!.incoming.isClosed) {
      _socket!.incoming.add(jsonEncode(message));
    }
  }

  void _onMessage(String text) {
    final message = jsonDecode(text) as Map<String, dynamic>;
    heard.add(message);
    final id = message['id'];
    switch (message['type']) {
      case 'auth':
        _say({'type': message['access_token'] == token ? 'auth_ok' : 'auth_invalid'});
      case 'ping':
        _say({'id': id, 'type': 'pong'});
      case 'get_states':
        _say({'id': id, 'type': 'result', 'success': true, 'result': [for (final entityId in states.keys) _stateOf(entityId)]});
      default:
        _say({'id': id, 'type': 'result', 'success': true, 'result': null});
    }
  }
}

class _FakeSocket extends Fake implements WebSocketChannel {
  final StreamController<dynamic> incoming = StreamController();
  final Completer<void> _ready = Completer();
  final void Function(String) _onMessage;

  _FakeSocket(this._onMessage);

  void fail() {
    _ready.completeError(WebSocketChannelException('refused'));
    incoming
      ..addError(WebSocketChannelException('refused'))
      ..close();
  }

  @override
  Future<void> get ready => _ready.future;

  @override
  Stream get stream => incoming.stream;

  @override
  late final WebSocketSink sink = _FakeSink(this);
}

class _FakeSink extends Fake implements WebSocketSink {
  final _FakeSocket _socket;

  _FakeSink(this._socket);

  @override
  void add(dynamic message) => _socket._onMessage(message as String);

  @override
  Future<void> close([int? closeCode, String? closeReason]) async => unawaited(_socket.incoming.close());
}
