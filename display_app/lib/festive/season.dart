import 'eve.dart';

/// The Christmas settings of config.json, as `config.festive`. What is missing or no day is as in
/// backend/src/config/festive.js, because a file from before the update has none of it.
typedef ChristmasSettings = ({bool isEnabled, String from, String to, LookName look, TryOut? tryOut});

/// "Show it now" for one of the looks, as on any day or as on Christmas Eve.
typedef TryOut = ({LookName look, DateTime until, bool isEve});

/// Whether the festive days move, as `config.festive.animations`, and what a try-out asks for. Off unless somebody switched it on:
/// drawing the whole screen 15 times a second can hang the graphics chip of a small board.
typedef Movement = ({bool moves, ({DateTime until, bool moves})? tryOut});

Movement movementOf(Map<String, dynamic>? config) {
  final festive = _map(config?['festive']), tryOut = _map(festive['tryOut']);
  final moves = festive['animations'] == true, until = DateTime.tryParse('${tryOut['until']}');
  return (moves: moves, tryOut: until == null ? null : (until: until, moves: tryOut['animations'] is bool ? tryOut['animations'] as bool : moves));
}

/// The looks in looks/.
enum LookName { village, paper }

/// What of Christmas is on the mirror. The tree is lit all day, only on Christmas Eve it is dark until its [evening].
typedef Christmas = ({LookName look, Evening? evening});

/// How long "Show it now" shows it.
const tryOutTime = Duration(minutes: 2);

/// How long the tree is dark in a try-out of Christmas Eve: enough to see that it is, and to walk to the mirror.
const tryOutDark = Duration(seconds: 12);

ChristmasSettings christmasSettings(Map<String, dynamic>? config) {
  final festive = _map(config?['festive']);
  final christmas = _map(festive['christmas']);
  final tryOut = _map(festive['tryOut']);
  final [from, to] = [christmas['from'], christmas['to']];
  final areDays = _isDay(from) && _isDay(to);
  final until = DateTime.tryParse('${tryOut['until']}');
  return (
    isEnabled: christmas['enabled'] != false,
    from: areDays ? from as String : '12-23',
    to: areDays ? to as String : '12-27',
    look: _lookOf(christmas['look']),
    tryOut: (tryOut['mode'] == 'christmas' || tryOut['mode'] == 'christmas_eve') && until != null
        ? (look: _lookOf(tryOut['look']), until: until, isEve: tryOut['mode'] == 'christmas_eve')
        : null,
  );
}

LookName _lookOf(Object? name) => LookName.values.asNameMap()[name] ?? LookName.village;

extension ChristmasDays on ChristmasSettings {
  /// What is on the mirror at a time, as its own clock shows it: from the first minute of the first day to the last minute of
  /// the last one, and in a try-out. Null at all other times.
  Christmas? at(DateTime now) {
    if (isTryOutAt(now)) {
      final (:look, :until, :isEve) = tryOut!;
      return (look: look, evening: isEve ? (lightsUp: until.subtract(tryOutTime - tryOutDark), ends: until) : null);
    }
    final today = now.toLocal();
    if (!isEnabled || !_isInRange(today)) return null;
    final isEve = today.month == 12 && today.day == 24;
    return (look: look, evening: isEve ? (lightsUp: DateTime(today.year, 12, 24, eveHour), ends: DateTime(today.year, 12, 25)) : null);
  }

  bool isTryOutAt(DateTime now) => isTriedOutAt(now, tryOut?.until);

  /// When to look again. Null when it is off today and tomorrow.
  DateTime? nextLook(DateTime now) {
    if (isTryOutAt(now)) return tryOut!.until;
    final local = now.toLocal();
    final midnight = DateTime(local.year, local.month, local.day + 1);
    return at(now) != null || at(midnight) != null ? midnight : null;
  }

  bool _isInRange(DateTime day) {
    String two(int number) => number.toString().padLeft(2, '0');
    final today = '${two(day.month)}-${two(day.day)}';
    final isAfterStart = today.compareTo(from) >= 0;
    final isBeforeEnd = today.compareTo(to) <= 0;
    return from.compareTo(to) <= 0 ? isAfterStart && isBeforeEnd : isAfterStart || isBeforeEnd;
  }
}

/// Whether a try-out [until] a time goes on. One that is further away than it can be was asked for before the clock of the board
/// was set back.
bool isTriedOutAt(DateTime now, DateTime? until) => until != null && until.isAfter(now) && until.difference(now) <= tryOutTime;

Map _map(Object? value) => value is Map ? value : const {};

/// "12-23". 29 February is one: in the other years a range from it starts on 1 March and one to it ends on 28 February.
bool _isDay(Object? value) {
  if (value is! String || !RegExp(r'^\d\d-\d\d$').hasMatch(value)) return false;
  final [month, day] = value.split('-').map(int.parse).toList();
  final date = DateTime.utc(2024, month, day);
  return date.month == month && date.day == day;
}
