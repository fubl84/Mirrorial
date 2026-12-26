import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';

/// A bin that is collected on [day], at midnight in local time.
typedef Collection = ({DateTime day, String name, Color color});

/// Reads `bins` of /api/display/context. A backend from before the update sends none.
List<Collection> collectionsFrom(Object? json) => [
      for (final entry in json is List ? json : const [])
        if (entry is Map)
          if (DateTime.tryParse('${entry['day']}') case final day?) (day: day, name: '${entry['name'] ?? ''}', color: _colorFrom(entry['color'])),
    ];

Color _colorFrom(Object? text) => switch (text) {
      final String text when RegExp(r'^#[0-9a-fA-F]{6}$').hasMatch(text) => Color(int.parse(text.substring(1), radix: 16) | 0xFF000000),
      _ => const Color(0xFFD4D4D8),
    };

/// The collections that are still to come, seen from [today]. Two that say the same are equal, so nobody draws them again.
@immutable
class BinDays {
  final DateTime today;
  final List<Collection> collections;

  BinDays(this.today, Iterable<Collection> all) : collections = [for (final each in all) if (!each.day.isBefore(today)) each];

  /// By day, the next one first.
  List<({DateTime day, List<Collection> bins})> get days {
    final byDay = <DateTime, List<Collection>>{};
    for (final each in collections) {
      (byDay[each.day] ??= []).add(each);
    }
    return [for (final day in byDay.keys.toList()..sort()) (day: day, bins: byDay[day]!)];
  }

  /// In how many days. Counted in UTC, because the day on which the clock changes has 23 or 25 hours.
  int until(DateTime day) => DateTime.utc(day.year, day.month, day.day).difference(DateTime.utc(today.year, today.month, today.day)).inDays;

  @override
  bool operator ==(Object other) => other is BinDays && other.today == today && listEquals(other.collections, collections);

  @override
  int get hashCode => Object.hash(today, Object.hashAll(collections));
}
