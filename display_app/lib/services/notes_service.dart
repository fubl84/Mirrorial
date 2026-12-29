import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../festive/season.dart';
import '../layout/layout_helpers.dart';
import '../models/note.dart';
import 'backend_client.dart';
import 'config_service.dart';
import 'context_service.dart';
import 'day_scene.dart';
import 'polling.dart';

/// Asks for the notes on the mirror and says which of them have been on the glass.
///
/// The backend answers when there is something new, so a note is there at once although nobody asks every second. The live picture
/// asks once a minute, and when the page says that there is something new: a browser has only six connections to the mirror.
class NotesService {
  static const _wait = Duration(seconds: 50); // the backend waits no longer than this, see backend/src/notes/http.js
  static const _pause = Duration(seconds: 1);

  final Ref ref;
  final _memory = PollMemory<List<Note>>(PollTracker(maxBackoff: const Duration(minutes: 1)));
  final _seen = <String>{};
  List<Note> _last = const [];
  String? _tag;

  /// How far those that take turns have come. It outlives the page of a part that takes turns itself.
  int turn = 0;

  NotesService(this.ref);

  /// The same list again when nothing has changed, so that nobody draws a picture for it.
  Future<List<Note>> _fetch() async {
    final answer = await ref.read(backendClientProvider).getJson(
          resolveBackendBaseUrl(ref.read(configStreamProvider).value),
          '/api/display/notes',
          query: {
            if (_tag case final tag? when !kIsWeb) ...{'after': tag, 'wait': '${_wait.inSeconds}'},
          },
          timeout: _wait * 1.3,
        );
    if (answer is! Map) {
      throw const BackendException('The backend answer had an unexpected shape.');
    }
    final tag = '${answer['tag']}';
    if (tag != _tag) {
      final notes = notesFrom(answer['notes']);
      if (notes.firstOrNull?.id != _last.firstOrNull?.id) turn = 0;
      _last = notes;
      _tag = tag;
    }
    return _last;
  }

  /// A backend that restarts takes nothing off the wall.
  Stream<List<Note>> watch() {
    _memory.askNow();
    return pollWithLastGood<List<Note>>(
      fetch: _fetch,
      interval: () => kIsWeb ? const Duration(minutes: 1) : _pause,
      placeholder: () => const [],
      memory: _memory,
      now: ref.read(briefClockProvider),
    ).map((result) => result.value);
  }

  bool hasSeen(Note note) => _seen.contains(note.id);

  /// [note] is on the glass. The answer is whether it may be written letter by letter: the backend says so once, also when the display
  /// starts again. The live picture is not the wall, and says nothing.
  Future<bool> show(Note note) async {
    if (!_seen.add(note.id) || kIsWeb) return false;
    try {
      final baseUrl = resolveBackendBaseUrl(ref.read(configStreamProvider).value);
      final answer = await ref.read(backendClientProvider).postJson(baseUrl, '/api/display/notes/${note.id}/shown', const {});
      return answer is Map && answer['writes'] == true;
    } on BackendException {
      return false; // then it stands there without a movement
    }
  }
}

final notesServiceProvider = Provider((ref) => NotesService(ref));

/// Something has changed. Only the page says so, to its live picture.
final noteNewsProvider = StreamProvider<int>((ref) => const Stream.empty());

final _notesProvider = StreamProvider.autoDispose<List<Note>>((ref) {
  final service = ref.watch(notesServiceProvider);
  ref.watch(noteNewsProvider);
  return service.watch();
});

/// The notes that are to be read now, the newest one first. One that is over goes by itself, also while the backend is away.
final visibleNotesProvider = Provider.autoDispose<List<Note>>((ref) {
  final notes = ref.watch(_notesProvider).value ?? const [];
  final now = ref.watch(briefClockProvider)();
  // A clock that is wrong says nothing about an end. The backend knows it too, and sends only what may be shown.
  if (!ref.watch(clockIsSureProvider)()) return notes;
  final left = notes.any((note) => note.isOverAt(now)) ? [for (final note in notes) if (!note.isOverAt(now)) note] : notes;
  final next = [for (final note in left) if (note.until case final until?) until].fold<DateTime?>(null, (first, until) => first == null || until.isBefore(first) ? until : first);
  if (next != null) {
    final timer = Timer(next.difference(now), ref.invalidateSelf);
    ref.onDispose(timer.cancel);
  }
  return left;
});

/// Whether a note may write itself at all. It is the switch for the animations of the festive days, because the reason is the same.
final noteMovesProvider = Provider.autoDispose<bool>((ref) => ref.watch(configStreamProvider.select((config) => movementOf(config.valueOrNull).moves)));

/// The parts of the mirror that have nothing to say. On a mirror without a place for notes nobody asks for them.
final silentPartsProvider = Provider.autoDispose<SilentParts>((ref) {
  final hasNotes = ref.watch(configStreamProvider.select((config) => getAllModules(config.valueOrNull ?? const {}).any((module) => module['type'] == 'notes')));
  return (
    brief: ref.watch(visibleBriefProvider.select((card) => card.isEmpty)),
    notes: !hasNotes || ref.watch(visibleNotesProvider.select((notes) => notes.isEmpty)),
  );
});
