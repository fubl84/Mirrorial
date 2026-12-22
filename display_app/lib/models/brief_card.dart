import 'package:flutter/foundation.dart';

/// Without an answer of the backend the card stays for two hours.
const _cardHolds = Duration(hours: 2);

/// The note has no end of its own and can tell the time in another place, so it goes much sooner.
const _noteHolds = Duration(minutes: 5);

/// What the mirror says about the day: up to three lines and one dim note. The backend writes every word of it.
@immutable
class BriefCard {
  static const empty = BriefCard(lines: [], note: null);

  final List<BriefLine> lines;
  final String? note;

  const BriefCard({required this.lines, required this.note});

  /// Reads `card` of the payload. An older backend sends none, which is the same as nothing to say.
  factory BriefCard.fromJson(Object? json) {
    if (json is! Map) {
      return empty;
    }
    final lines = json['lines'];
    final note = json['note'];
    return BriefCard(
      lines: lines is List ? lines.map(BriefLine.fromJson).nonNulls.toList() : const [],
      note: note is String && note.trim().isNotEmpty ? note : null,
    );
  }

  bool get isEmpty => lines.isEmpty && note == null;

  /// What of the card is still true at [now], when the backend last confirmed it at [answeredAt].
  BriefCard at(DateTime now, {required DateTime answeredAt}) {
    if (!now.isBefore(_endWithoutAnswer(answeredAt))) {
      return empty;
    }
    return BriefCard(
      lines: lines.map((line) => line.at(now)).nonNulls.toList(),
      note: now.isBefore(answeredAt.add(_noteHolds)) ? note : null,
    );
  }

  /// The next moment after [now] at which [at] gives another card. Null when there is none.
  DateTime? nextChange(DateTime now, {required DateTime answeredAt}) {
    final moments = [
      for (final line in lines) ...[line.until, if (line.liveUntil case final liveUntil?) liveUntil],
      if (note != null) answeredAt.add(_noteHolds),
      if (!isEmpty) _endWithoutAnswer(answeredAt),
    ].where((moment) => moment.isAfter(now));
    return moments.isEmpty ? null : moments.reduce((a, b) => a.isBefore(b) ? a : b);
  }

  @override
  bool operator ==(Object other) => other is BriefCard && other.note == note && listEquals(other.lines, lines);

  @override
  int get hashCode => Object.hash(note, Object.hashAll(lines));
}

/// Never into the next day: "tomorrow" would then mean the wrong one.
DateTime _endWithoutAnswer(DateTime answeredAt) {
  final day = answeredAt.toLocal();
  final midnight = DateTime(day.year, day.month, day.day + 1);
  final end = answeredAt.add(_cardHolds);
  return end.isBefore(midnight) ? end : midnight;
}

/// One line is one event: when, what, and a few short clauses.
@immutable
class BriefLine {
  /// Stays the same while the line is about the same thing, also when its words change.
  final String key;

  /// Somebody has to act on it now, or solve a problem.
  final bool act;

  /// "Morgen", "Jetzt" or empty.
  final String day;

  /// "15:00", "Abend" or empty.
  final String time;
  final String main;
  final List<String> detail;
  final DateTime until;

  /// Until when [detail] is true, for a delay or a countdown. Null when it is as true as the line.
  final DateTime? liveUntil;

  const BriefLine({
    required this.key,
    required this.act,
    required this.day,
    required this.time,
    required this.main,
    required this.detail,
    required this.until,
    required this.liveUntil,
  });

  /// Null when a part is missing or of another kind: half a line can say something untrue.
  static BriefLine? fromJson(Object? json) {
    if (json
        case {
          'key': final String key,
          'tone': final String tone,
          'when': {'day': final String day, 'time': final String time},
          'main': final String main,
          'detail': final List<Object?> detail,
          'until': final String until,
        } when main.trim().isNotEmpty && detail.every((clause) => clause is String)) {
      final end = DateTime.tryParse(until);
      final live = json['liveUntil'];
      final liveUntil = live is String ? DateTime.tryParse(live) : null;
      if (end == null || (live != null && liveUntil == null)) {
        return null;
      }
      return BriefLine(
        key: key,
        act: tone == 'act',
        day: day,
        time: time,
        main: main,
        detail: detail.cast<String>(),
        until: end,
        liveUntil: liveUntil,
      );
    }
    return null;
  }

  BriefLine? at(DateTime now) {
    if (!now.isBefore(until)) {
      return null;
    }
    final live = liveUntil;
    return live == null || now.isBefore(live) ? this : withoutDetail;
  }

  BriefLine get withoutDetail =>
      BriefLine(key: key, act: act, day: day, time: time, main: main, detail: const [], until: until, liveUntil: null);

  @override
  bool operator ==(Object other) =>
      other is BriefLine &&
      other.key == key &&
      other.act == act &&
      other.day == day &&
      other.time == time &&
      other.main == main &&
      listEquals(other.detail, detail) &&
      other.until == until &&
      other.liveUntil == liveUntil;

  @override
  int get hashCode => Object.hash(key, act, day, time, main, Object.hashAll(detail), until, liveUntil);
}
