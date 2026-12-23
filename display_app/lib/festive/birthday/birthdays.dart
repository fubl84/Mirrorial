import 'package:flutter/foundation.dart';

import '../season.dart';
import 'countdown.dart';

/// The next birthday of somebody in the household. [turning] is null when the age may not be shown.
typedef Birthday = ({String name, DateTime day, int? turning});

/// Somebody whose birthday it is today, and how old he gets. Null when that may not be shown.
typedef Celebrated = ({String name, int? turning});

/// The age that all of them get today, or null.
int? ageOf(List<Celebrated> today) {
  final ages = {for (final person in today) person.turning};
  return ages.length == 1 ? ages.single : null;
}

/// Reads `birthdays` of /api/display/context. A backend from before the update sends none.
List<Birthday> birthdaysFrom(Object? json) => [
      for (final entry in json is List ? json : const [])
        if (entry is Map)
          if (DateTime.tryParse('${entry['day']}') case final day?) (name: '${entry['name'] ?? ''}', day: day, turning: entry['turning'] as int?),
    ];

/// The birthday settings of config.json, as `config.festive`. A try-out shows the days before a birthday or the day itself.
typedef BirthdaySettings = ({bool isEnabled, ({DateTime until, bool isDay})? tryOut});

BirthdaySettings birthdaySettings(Map<String, dynamic>? config) {
  final festive = config?['festive'];
  final birthday = festive is Map ? festive['birthday'] : null, tryOut = festive is Map ? festive['tryOut'] : null;
  final until = tryOut is Map ? DateTime.tryParse('${tryOut['until']}') : null;
  return (
    isEnabled: birthday is! Map || birthday['enabled'] != false,
    tryOut: switch (tryOut is Map ? tryOut['mode'] : null) {
      'birthday_before' when until != null => (until: until, isDay: false),
      'birthday' when until != null => (until: until, isDay: true),
      _ => null,
    },
  );
}

extension BirthdayDays on BirthdaySettings {
  /// What is on the mirror at a time, by the days or because somebody tries it out. A try-out takes the names of the next
  /// birthday, and none when nobody has one.
  Party? at(DateTime now, List<Birthday> birthdays) {
    if (!isTriedOutAt(now, tryOut?.until)) return isEnabled ? Party.at(now, birthdays) : null;
    final (:until, :isDay) = tryOut!;
    final first = birthdays.isEmpty ? null : birthdays.map((birthday) => birthday.day).reduce((a, b) => a.isBefore(b) ? a : b);
    final next = [for (final birthday in birthdays) if (birthday.day == first) (name: birthday.name, turning: birthday.turning)];
    if (isDay) return Party(today: next.isEmpty ? const [(name: '', turning: null)] : next, countdown: Countdown.to(DateTime(now.year, now.month, now.day)), ends: until);
    final countdown = Countdown.tryOut(until, tryOutTime);
    return Party(coming: next.isEmpty ? const [''] : [for (final person in next) person.name], days: Countdown.days - countdown.daysOver(now), countdown: countdown);
  }

  /// When to look again. Null when no birthday is near.
  DateTime? nextLook(DateTime now, List<Birthday> birthdays) {
    if (isTriedOutAt(now, tryOut?.until)) {
      final (:until, :isDay) = tryOut!;
      return isDay ? until : Countdown.tryOut(until, tryOutTime).nextDay(now);
    }
    final local = now.toLocal(), midnight = DateTime(local.year, local.month, local.day + 1);
    return isEnabled && (Party.at(now, birthdays) != null || Party.at(midnight, birthdays) != null) ? midnight : null;
  }
}

/// What of birthdays is on the mirror: the days before one, the day itself, or both when two are close together.
@immutable
class Party {
  /// Whose birthday it is today. Empty on the days before.
  final List<Celebrated> today;

  /// Whose birthday comes next, and in how many days. Empty when none is near.
  final List<String> coming;
  final int days;

  /// When the presents come. All of them are there on the day itself.
  final Countdown countdown;

  /// When a try-out of the day is over.
  final DateTime? ends;

  const Party({this.today = const [], this.coming = const [], this.days = 0, required this.countdown, this.ends});

  /// What is on the mirror at a time, as its own clock shows it. Null when no birthday is near.
  static Party? at(DateTime now, List<Birthday> birthdays) {
    final date = _dateOf(now.toLocal());
    final soon = [for (final birthday in birthdays) (name: birthday.name, turning: birthday.turning, days: _days(date, birthday.day))].where((birthday) => birthday.days >= 0 && birthday.days <= Countdown.days).toList();
    if (soon.isEmpty) return null;
    final today = [for (final (:name, :turning, :days) in soon) if (days == 0) (name: name, turning: turning)];
    final next = [for (final birthday in soon) if (birthday.days > 0) birthday.days];
    final days = next.isEmpty ? 0 : next.reduce((a, b) => a < b ? a : b);
    return Party(
      today: today,
      coming: [if (days > 0) for (final birthday in soon) if (birthday.days == days) birthday.name],
      days: days,
      countdown: Countdown.to(DateTime(date.year, date.month, date.day + (today.isEmpty ? days : 0))),
    );
  }

  static DateTime _dateOf(DateTime time) => DateTime(time.year, time.month, time.day);

  /// Whole days, also when the clocks are changed in between.
  static int _days(DateTime from, DateTime to) => DateTime.utc(to.year, to.month, to.day).difference(DateTime.utc(from.year, from.month, from.day)).inDays;

  @override
  bool operator ==(Object other) =>
      other is Party && listEquals(other.today, today) && listEquals(other.coming, coming) && other.days == days && other.countdown == countdown && other.ends == ends;

  @override
  int get hashCode => Object.hash(Object.hashAll(today), Object.hashAll(coming), days, countdown, ends);
}
