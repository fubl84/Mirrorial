import 'package:flutter/foundation.dart';

/// Somebody comes to the presents. [day] is 0 to 2, [number] counts the visits of a day.
typedef Visit = ({int day, int number, DateTime from});

/// The three days in which the presents come. Each visit has its fixed time, so after a restart everything stands where it stood.
///
/// A try-out has the same three days, only that each takes 40 seconds.
@immutable
class Countdown {
  static const days = 3;

  /// No visit takes longer.
  static const visitTime = Duration(milliseconds: 9600);

  /// The first moment of the birthday, and the length of a day of a try-out.
  final DateTime end;
  final Duration? short;

  const Countdown._(this.end, this.short);

  /// Up to a [day] of the calendar.
  const Countdown.to(DateTime day) : this._(day, null);

  /// All three days between now and [end].
  // ignore: prefer_const_constructors_in_immutables, a division of times is no constant
  Countdown.tryOut(DateTime end, Duration all) : this._(end, all ~/ days);

  /// A guest every half an hour from 7 to 21 o'clock. In a try-out one after the other.
  int get visitsPerDay => short == null ? 29 : 4;

  DateTime _start(int day, int number) => switch (short) {
        null => DateTime(end.year, end.month, end.day - days + day, 7, 30 * number),
        final length => end.subtract(length * (days - day)).add(length * number ~/ visitsPerDay + const Duration(milliseconds: 200)),
      };

  DateTime _midnight(int day) => switch (short) {
        null => DateTime(end.year, end.month, end.day - days + day),
        final length => end.subtract(length * (days - day)),
      };

  /// How many of the three days are over.
  int daysOver(DateTime now) => [for (var day = 1; day <= days; day++) if (!now.isBefore(_midnight(day))) day].length;

  DateTime nextDay(DateTime now) => _midnight(daysOver(now) + 1);

  /// The visit that goes on, or the one that comes next. Null after the last one.
  Visit? visitAt(DateTime now) {
    for (var day = daysOver(now); day < days; day++) {
      for (var number = 0; number < visitsPerDay; number++) {
        final from = _start(day, number);
        if (now.isBefore(from.add(visitTime))) return (day: day, number: number, from: from);
      }
    }
    return null;
  }

  /// The visits in which [count] presents come, one for each. Null for those that are there when a day begins.
  List<({int day, int? number})> arrivals(int count) {
    final all = <({int day, int? number})>[];
    for (var day = 0; day < days; day++) {
      final share = count * (day + 1) ~/ days - count * day ~/ days;
      final brought = share <= 1 ? 0 : (share - 1).clamp(0, visitsPerDay);
      for (var i = 0; i < share; i++) {
        final late = i - (share - brought);
        all.add((day: day, number: late < 0 ? null : ((late + 0.5) / brought * visitsPerDay).floor()));
      }
    }
    return all;
  }

  /// From when on what comes at this visit stands in its place.
  DateTime standsFrom(({int day, int? number}) arrival) => arrival.number == null ? _midnight(arrival.day) : _start(arrival.day, arrival.number!).add(visitTime);

  /// Whether it stands there at a time.
  bool isThere(({int day, int? number}) arrival, DateTime now) => !now.isBefore(standsFrom(arrival));

  @override
  bool operator ==(Object other) => other is Countdown && other.end == end && other.short == short;

  @override
  int get hashCode => Object.hash(end, short);
}
