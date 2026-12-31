import 'package:flutter/foundation.dart';

/// Something in the air that has to be told today, as GET /api/display/air answers it. Its words are 'air_<what>' and
/// 'air_<level>' in display_preferences.dart. UV has a [value], and [at] is when it is the highest from now on.
typedef AirItem = ({String what, String level, bool isHigh, int? value, DateTime? at, bool isNow});

class AirDay {
  static const pollen = ['alder', 'birch', 'grass', 'mugwort', 'ragweed', 'olive'];

  /// When Open-Meteo gave the answer.
  final DateTime at;
  final bool isOld;

  /// The end of this day at the place.
  final DateTime until;

  /// False where nobody knows them, as everywhere outside Europe.
  final bool hasPollen;
  final List<AirItem> raised; // the high ones first

  const AirDay({required this.at, required this.isOld, required this.until, required this.hasPollen, required this.raised});

  factory AirDay.fromJson(Map<String, dynamic> json) => AirDay(
        at: DateTime.parse(json['at'] as String),
        isOld: json['isOld'] == true,
        until: DateTime.parse(json['until'] as String),
        hasPollen: json['hasPollen'] == true,
        raised: [
          for (final item in json['raised'] as List)
            (
              what: item['what'] as String,
              level: item['level'] as String,
              isHigh: item['isHigh'] == true,
              value: (item['value'] as num?)?.toInt(),
              at: item['at'] == null ? null : DateTime.parse(item['at'] as String),
              isNow: item['isNow'] == true,
            ),
        ],
      );
}

/// What the tile says. Two that are equal look the same, so that nothing is drawn while nothing changes.
@immutable
class AirReport {
  /// The label in the place of everything else, when there is nothing to tell.
  final String? whyNot;

  /// Of what the family has chosen.
  final List<AirItem> raised;

  /// What was looked at, for the calm line: 'pollen' or the only chosen kind of it, 'uv', 'air'.
  final List<String> looked;

  /// From when the values are, when they are old.
  final DateTime? oldFrom;

  const AirReport._({this.whyNot, this.raised = const [], this.looked = const [], this.oldFrom});

  /// [config] is that of the part. [isAway] when the backend does not answer.
  factory AirReport.of(Map config, AirDay? day, {String? whyNot, bool isAway = false}) {
    final kinds = [for (final kind in AirDay.pollen) if ((config['pollen'] as Map?)?[kind] == true) kind];
    final others = [for (final what in ['uv', 'air']) if (config[what] == true) what];
    if (kinds.isEmpty && others.isEmpty) return const AirReport._(whyNot: 'air_nothing_chosen');
    if (day == null) return AirReport._(whyNot: whyNot ?? 'air_no_values');
    if (others.isEmpty && !day.hasPollen) return const AirReport._(whyNot: 'air_only_europe');
    return AirReport._(
      raised: [for (final item in day.raised) if (kinds.contains(item.what) || others.contains(item.what)) item],
      looked: [if (kinds.isNotEmpty && day.hasPollen) kinds.length == 1 ? kinds.single : 'pollen', ...others],
      oldFrom: day.isOld || isAway ? day.at : null,
    );
  }

  @override
  bool operator ==(Object other) =>
      other is AirReport && other.whyNot == whyNot && other.oldFrom == oldFrom && listEquals(other.raised, raised) && listEquals(other.looked, looked);

  @override
  int get hashCode => Object.hash(whyNot, oldFrom, Object.hashAll(raised), Object.hashAll(looked));
}
