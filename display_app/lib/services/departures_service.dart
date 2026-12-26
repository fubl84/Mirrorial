import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/departures.dart';
import 'backend_client.dart';
import 'config_service.dart';
import 'context_service.dart';
import 'polling.dart';

/// What a part for the departures asks the backend, null when it has no stop. How long the way there takes is not in it: that only
/// changes what is dim.
String? departuresQuestionOf(Map settings) {
  final stop = settings['stop'];
  if (stop is! Map || stop['lat'] is! num || stop['lon'] is! num || '${stop['name'] ?? ''}'.trim().isEmpty) {
    return null;
  }
  return jsonEncode({'stop': stop, 'lines': settings['lines'] ?? const []});
}

class DeparturesService {
  final Ref ref;
  final _memories = PollMemories<DepartureBoard?>(() => PollTracker(maxBackoff: const Duration(minutes: 1)));

  DeparturesService(this.ref);

  Future<DepartureBoard> _fetch(String question) async {
    final config = ref.read(configStreamProvider).value;
    final answer = await ref.read(backendClientProvider).postJson(resolveBackendBaseUrl(config), '/api/display/departures', jsonDecode(question));
    return DepartureBoard.fromJson(answer as Map<String, dynamic>);
  }

  Stream<PollResult<DepartureBoard?>> watch(String question) {
    final memory = _memories.of(question);
    return pollWithLastGood<DepartureBoard?>(
      fetch: () => _fetch(question),
      interval: () => (memory.value?.nextIn ?? Duration.zero) + const Duration(seconds: 1),
      placeholder: () => null,
      memory: memory,
      now: ref.read(briefClockProvider),
    );
  }
}

final departuresServiceProvider = Provider((ref) => DeparturesService(ref));

/// One for each question, so two parts with the same stop and the same lines share it.
final departureBoardProvider = StreamProvider.autoDispose.family<PollResult<DepartureBoard?>, String>(
  (ref, question) => ref.watch(departuresServiceProvider).watch(question),
);

/// [isAsking] until the first answer. [stale] says from when old rows are, or that there never were any.
typedef DeparturesAnswer = ({List<DepartureRow> rows, bool isAsking, StaleInfo? stale});

/// It counts the minutes down by the clock of the mirror, and looks at a new answer only when the next minute begins. So the mirror
/// draws one picture for both.
class DeparturesNotifier extends AutoDisposeFamilyNotifier<DeparturesAnswer, String> {
  Timer? _nextMinute;

  @override
  DeparturesAnswer build(String arg) {
    ref.listen(departureBoardProvider(arg), (_, __) {
      if (state.rows.isEmpty) _look(); // nobody waits a minute in front of an empty part
    });
    ref.onDispose(() => _nextMinute?.cancel());
    return _read();
  }

  void _look() {
    final next = _read();
    final isSame = listEquals(next.rows, state.rows) && next.isAsking == state.isAsking && next.stale?.dataFrom == state.stale?.dataFrom && (next.stale == null) == (state.stale == null);
    if (!isSame) state = next;
  }

  DeparturesAnswer _read() {
    final now = ref.read(briefClockProvider)();
    _nextMinute?.cancel();
    _nextMinute = Timer(Duration(milliseconds: 60000 - now.millisecondsSinceEpoch % 60000), _look);

    final answer = ref.read(departureBoardProvider(arg)).valueOrNull;
    final board = answer?.value;
    return (
      rows: board == null ? const [] : rowsAt(board.departures, now),
      isAsking: answer == null,
      stale: board == null ? answer?.stale : (board.isOld || answer!.stale != null ? StaleInfo(board.at) : null),
    );
  }
}

final departuresProvider = NotifierProvider.autoDispose.family<DeparturesNotifier, DeparturesAnswer, String>(DeparturesNotifier.new);
