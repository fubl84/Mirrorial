import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';

/// Something that somebody has written for the mirror, as backend/src/notes/http.js sends it.
@immutable
class Note {
  final String id;
  final String text;

  /// '' when nobody has signed it.
  final String name;
  final Color color;

  /// Null as long as the mirror does not know the time. Then it has no end yet either.
  final DateTime? sent;
  final DateTime? until;
  final bool writesItself;

  const Note({required this.id, required this.text, this.name = '', this.color = plain, this.sent, this.until, this.writesItself = false});

  static const plain = Color(0xFFD4D4D8);

  bool isOverAt(DateTime now) => until != null && !until!.isAfter(now);
}

/// The newest one first. What cannot be read is left out, and the others stay.
List<Note> notesFrom(Object? json) => [
      if (json is List)
        for (final note in json)
          if (note case {'id': final String id, 'text': final String text})
            Note(
              id: id,
              text: text,
              name: '${note['name'] ?? ''}',
              color: _colorFrom(note['color']) ?? Note.plain,
              sent: DateTime.tryParse('${note['sent']}'),
              until: DateTime.tryParse('${note['until']}'),
              writesItself: note['writesItself'] == true,
            ),
    ];

Color? _colorFrom(Object? hex) =>
    hex is String && RegExp(r'^#[0-9a-fA-F]{6}$').hasMatch(hex) ? Color(int.parse(hex.substring(1), radix: 16) | 0xFF000000) : null;
