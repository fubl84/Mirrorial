import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../festive/festive.dart';
import '../../layout/layout_helpers.dart';
import '../../models/note.dart';
import '../../services/context_service.dart';
import '../../services/day_scene.dart';
import '../../services/display_preferences.dart';
import '../../services/notes_service.dart';
import '../../services/slow_clock.dart';
import '../handwriting.dart';

/// What somebody has written for the mirror, as handwriting on the glass. The newest note is large, the one before it small below it.
/// Further ones take turns in the small place. Where two have no room, all of them take turns.
///
/// A note that writes itself does so once, when it comes, and then nothing moves. Without a note the grid shows nothing of this part.
class NotesModule extends ConsumerStatefulWidget {
  final ModuleLayoutData? layoutData;
  final Map<String, dynamic>? rootConfig;

  const NotesModule({super.key, this.layoutData, this.rootConfig});

  @override
  ConsumerState<NotesModule> createState() => _NotesModuleState();
}

class _NotesModuleState extends ConsumerState<NotesModule> {
  static const _turnTime = Duration(seconds: 12);

  late final NotesService _service;
  List<Note> _notes = const [];
  Timer? _turns;
  bool _takesTurns = false;

  @override
  void initState() {
    super.initState();
    _service = ref.read(notesServiceProvider);
  }

  @override
  void dispose() {
    _turns?.cancel();
    if (_takesTurns) _service.turn += 1; // when its page comes round again, it is the turn of the next one
    super.dispose();
  }

  void _setTurns({required bool isOn, required bool isStill}) {
    _takesTurns = isOn;
    if (!isOn || isStill) {
      _turns?.cancel();
      _turns = null;
    } else {
      _turns ??= Timer.periodic(_turnTime, (_) => setState(() => _service.turn += 1));
    }
  }

  @override
  Widget build(BuildContext context) {
    final notes = ref.watch(visibleNotesProvider);
    if (notes.isNotEmpty) _notes = notes; // the last one fades out as it was
    if (_notes.isEmpty) return const SizedBox.shrink();
    final today = ref.watch(_todayProvider), isNight = ref.watch(daySceneProvider) == DayScene.night;

    // What fits is measured, and at the start a note can be there before the font.
    return ListenableBuilder(
      listenable: PaintingBinding.instance.systemFonts,
      builder: (context, _) => LayoutBuilder(
        builder: (context, constraints) {
          final places = _placesIn(constraints.biggest, Theme.of(context), today);
          _setTurns(isOn: places.takeTurns, isStill: isNight);
          final align = alignmentOf(widget.layoutData?.align);
          final page = Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: switch (align) { Alignment.topLeft => CrossAxisAlignment.start, Alignment.bottomRight => CrossAxisAlignment.end, _ => CrossAxisAlignment.center },
            children: [
              for (final (index, layout) in places.layouts.indexed)
                Padding(
                  key: ValueKey(layout.note.id),
                  padding: EdgeInsets.only(top: index == 0 ? 0 : places.gap),
                  child: _NoteOnGlass(layout, mayWrite: layout.note.id == _notes.first.id),
                ),
            ],
          );
          return align == null ? Center(child: page) : page;
        },
      ),
    );
  }

  ({List<HandLayout> layouts, double gap, bool takeTurns}) _placesIn(Size room, ThemeData theme, DateTime today) {
    final scale = math.max(0.77, theme.textTheme.bodyLarge!.fontSize! / 16); // as in readable_text.dart
    final gap = 22 * scale;
    final align = switch (alignmentOf(widget.layoutData?.align)) { Alignment.topLeft => TextAlign.left, Alignment.bottomRight => TextAlign.right, _ => TextAlign.center };
    HandLayout fit(Note note, double width, double height, HandSize size) => HandLayout.fit(note, when: _whenOf(note, today), room: Size(width, height), size: size, align: align, font: theme.textTheme.bodyLarge!.fontFamily);
    final width = room.width - (align == TextAlign.center ? math.min(80, room.width * 0.04) : 0); // the letters swing out

    if (_notes.length > 1) {
      final top = (room.height - gap) * 0.62;
      final newest = fit(_notes.first, width, top, (most: 96 * scale, least: 44 * scale, name: 50 * scale, light: 1));
      final earlier = [for (final note in _notes.skip(1)) fit(note, width, room.height - gap - top, (most: 54 * scale, least: 32 * scale, name: 40 * scale, light: 0.74))];
      if (newest.isWhole && earlier.every((layout) => layout.isWhole)) {
        return (layouts: [newest, earlier[_service.turn % earlier.length]], gap: gap, takeTurns: earlier.length > 1);
      }
    }
    final note = _notes[_service.turn % _notes.length];
    return (layouts: [fit(note, width, room.height, (most: 116 * scale, least: 26 * scale, name: 58 * scale, light: 1))], gap: 0, takeTurns: _notes.length > 1);
  }

  String _whenOf(Note note, DateTime today) {
    final sent = note.sent?.toLocal();
    if (sent == null) return '';
    final locale = resolveDisplayLocale(widget.rootConfig);
    final time = formatClockTime(sent, locale, use24HourFormat: resolveUse24HourFormat(null, widget.rootConfig));
    return sent.isBefore(today) ? '${translateDisplayLabel('yesterday', locale)} $time' : time;
  }
}

/// The day that it is. A note can stay over midnight.
final _todayProvider = Provider.autoDispose<DateTime>((ref) {
  final now = ref.watch(briefClockProvider)().toLocal();
  final timer = Timer(DateTime(now.year, now.month, now.day + 1).difference(now), ref.invalidateSelf);
  ref.onDispose(timer.cancel);
  return DateTime(now.year, now.month, now.day);
});

/// One note. Whoever sees it for the first time sees it written, when the note, the settings and the backend want it so.
class _NoteOnGlass extends ConsumerStatefulWidget {
  final HandLayout layout;
  final bool mayWrite;

  const _NoteOnGlass(this.layout, {required this.mayWrite});

  @override
  ConsumerState<_NoteOnGlass> createState() => _NoteOnGlassState();
}

class _NoteOnGlassState extends ConsumerState<_NoteOnGlass> {
  static const _patience = Duration(seconds: 2); // for the answer of the backend

  late final ValueListenable<double> _clock;
  ValueNotifier<double>? _pen; // null when all of it is there
  double _begun = 0;

  @override
  void initState() {
    super.initState();
    _clock = ref.read(slowClockProvider).pace(festivePace);
    final service = ref.read(notesServiceProvider), note = widget.layout.note;
    final writes = widget.mayWrite && note.writesItself && !service.hasSeen(note) && ref.read(noteMovesProvider) && ref.read(daySceneProvider) != DayScene.night;
    final answer = service.show(note);
    if (!writes) return;
    _pen = ValueNotifier(0);
    answer.timeout(_patience, onTimeout: () => false).then((mayWrite) {
      if (!mounted || _pen == null) return;
      if (!mayWrite) return _finish();
      _begun = _clock.value;
      _clock.addListener(_write);
    });
    // Nothing moves at night, and nobody waits for a pen that has stopped.
    ref.listenManual(daySceneProvider, (_, scene) => scene == DayScene.night ? _finish() : null);
  }

  @override
  void didUpdateWidget(_NoteOnGlass old) {
    super.didUpdateWidget(old);
    if (!widget.mayWrite) _finish(); // the next one has come, and there is only one pen
  }

  @override
  void dispose() {
    _clock.removeListener(_write);
    super.dispose();
  }

  void _write() {
    final written = (_clock.value - _begun) / widget.layout.writingSeconds;
    written < 1 ? _pen?.value = written : _finish();
  }

  void _finish() {
    _clock.removeListener(_write);
    if (_pen == null) return;
    setState(() => _pen = null);
  }

  @override
  Widget build(BuildContext context) => RepaintBoundary(child: Handwriting(widget.layout, pen: _pen));
}
