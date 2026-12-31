import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/air.dart';
import 'backend_client.dart';
import 'config_service.dart';
import 'context_service.dart';
import 'polling.dart';
import 'weather_service.dart';

/// The day of a place, or the label that says why there is none.
typedef AirAnswer = ({AirDay? day, String? whyNot});

/// What the parts for the air ask the backend. The place is that of the first weather part, null without one.
String? airQuestionOf(Map<String, dynamic>? rootConfig) =>
    weatherPartsOf(rootConfig).map((part) => weatherQuestionOf(part, path: '/api/display/air')).nonNulls.firstOrNull;

class AirService {
  static const _nothing = (day: null, whyNot: null);

  final Ref ref;
  final _memories = PollMemories<AirAnswer>(() => PollTracker(maxBackoff: const Duration(minutes: 1)));

  AirService(this.ref);

  Future<AirAnswer> _fetch(String question) async {
    try {
      final answer = await ref.read(backendClientProvider).getJson(resolveBackendBaseUrl(ref.read(configStreamProvider).value), question);
      return (day: AirDay.fromJson(answer as Map<String, dynamic>), whyNot: null);
    } on BackendException catch (error) {
      if (error.statusCode == 404) {
        return (day: null, whyNot: 'weather_place_unknown');
      }
      rethrow;
    }
  }

  Stream<PollResult<AirAnswer>> watch(String question) {
    final memory = _memories.of(question);
    final now = ref.read(briefClockProvider);
    return pollWithLastGood<AirAnswer>(
      fetch: () => _fetch(question),
      // The backend asks Open-Meteo every two hours, but the sun and the hours of bad air go by in between.
      interval: () => Duration(minutes: memory.value?.day == null ? 1 : 10),
      placeholder: () => _nothing,
      memory: memory,
      now: now,
      // Without the backend the values of yesterday would be told as those of today.
    ).map((result) => switch (result.value.day?.until) {
          final until? when !now().isBefore(until) => PollResult(_nothing, result.stale),
          _ => result,
        });
  }
}

final airServiceProvider = Provider((ref) => AirService(ref));

/// One for each place, so several parts share it.
final airProvider = StreamProvider.autoDispose.family<PollResult<AirAnswer>, String>((ref, question) => ref.watch(airServiceProvider).watch(question));
