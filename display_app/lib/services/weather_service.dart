import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../layout/layout_helpers.dart';
import 'backend_client.dart';
import 'config_service.dart';
import 'context_service.dart';
import 'polling.dart';

class WeatherData {
  final double temp;
  final double? feelsLike;
  final String visualKind; // of the kinds in backend/src/weather/kinds.js
  final bool isNight;
  final List<WeatherHour> hours;
  final List<WeatherForecastItem> forecast;

  /// When the weather service gave the answer.
  final DateTime? at;

  /// Set when the weather service has been silent for a while.
  final StaleInfo? stale;

  const WeatherData({
    required this.temp,
    required this.visualKind,
    this.isNight = false,
    this.feelsLike,
    this.hours = const [],
    this.forecast = const [],
    this.at,
    this.stale,
  });

  factory WeatherData.fromJson(Map<String, dynamic> json) {
    final now = json['now'] as Map<String, dynamic>;
    final at = DateTime.parse(json['at'] as String);
    return WeatherData(
      temp: (now['temp'] as num).toDouble(),
      feelsLike: (now['feelsLike'] as num?)?.toDouble(),
      visualKind: now['kind'] as String,
      isNight: now['isNight'] == true,
      hours: [
        for (final hour in json['hours'] as List)
          (
            start: DateTime.parse(hour['at'] as String),
            kind: hour['kind'] as String,
            isNight: hour['isNight'] == true,
            temp: (hour['temp'] as num).toDouble(),
            rain: hour['rain'] as num?,
          ),
      ],
      forecast: [
        for (final day in json['days'] as List)
          WeatherForecastItem(
            date: DateTime.parse(day['day'] as String),
            minTemp: (day['min'] as num).toDouble(),
            maxTemp: (day['max'] as num).toDouble(),
            visualKind: day['kind'] as String,
          ),
      ],
      at: at,
      stale: json['isOld'] == true ? StaleInfo(at) : null,
    );
  }

  /// What will be different in the next six hours. Rain that turns into showers stays rain.
  WeatherUpcomingChange? changeAfter(DateTime now) {
    String familyOf(String kind) => kind.replaceFirst('_showers', '');
    final present = familyOf(visualKind);
    for (final (:start, :kind, isNight: _, temp: _, rain: _) in hours) {
      final minutes = start.difference(now).inMinutes;
      if (minutes > 0 && minutes <= 6 * 60 && familyOf(kind) != present) {
        return WeatherUpcomingChange(code: _changeCode(present, familyOf(kind)), hoursUntil: (minutes / 60).round().clamp(1, 6));
      }
    }
    return null;
  }
}

/// [rain] is how likely it is that something falls in this hour, in percent.
typedef WeatherHour = ({DateTime start, String kind, bool isNight, double temp, num? rain});

class WeatherForecastItem {
  final DateTime date;
  final double minTemp;
  final double maxTemp;
  final String visualKind;

  const WeatherForecastItem({required this.date, required this.minTemp, required this.maxTemp, required this.visualKind});
}

class WeatherUpcomingChange {
  final String code;
  final int hoursUntil;

  const WeatherUpcomingChange({required this.code, required this.hoursUntil});
}

String _changeCode(String from, String to) => switch ((from, to)) {
      (_, 'rain' || 'snow' || 'storm' || 'fog') => '${to}_start',
      ('clear', 'partly_cloudy') => 'some_clouds',
      ('clear', 'cloudy') => 'clouds_increase',
      ('partly_cloudy', 'cloudy') => 'clouds_thicken',
      ('cloudy', 'partly_cloudy') => 'clouds_break',
      ('partly_cloudy' || 'cloudy', 'clear') => 'clearing',
      ('fog', _) => 'fog_lifts',
      ('snow', 'partly_cloudy' || 'cloudy') => 'snow_eases',
      ('rain' || 'storm', 'partly_cloudy' || 'cloudy') => 'rain_eases',
      _ => 'conditions_shift',
    };

/// The weather of a part, or the label that says why there is none.
typedef WeatherAnswer = ({WeatherData? weather, String? whyNot});

/// What a weather part asks the backend. It is the same for all parts with the same place, and null without a place. Under another
/// [path] there is something else about that place.
String? weatherQuestionOf(Map config, {String path = '/api/display/weather'}) {
  final place = switch (config) {
    {'lat': final num lat, 'lon': final num lon} => {'lat': '$lat', 'lon': '$lon'},
    {'location': final String name} when name.trim().isNotEmpty => {'q': name.trim()},
    _ => null,
  };
  return place == null ? null : '${Uri(path: path, queryParameters: place)}';
}

/// The name of the place. Without one of its own it is the town alone, as the page says it: "Bremen" of "Bremen, Deutschland".
String weatherNameOf(Map config) => [config['displayName'], '${config['location'] ?? ''}'.split(',').first]
    .whereType<String>()
    .map((name) => name.trim())
    .firstWhere((name) => name.isNotEmpty, orElse: () => '');

/// The settings of all weather parts of the mirror.
Iterable<Map> weatherPartsOf(Map<String, dynamic>? rootConfig) =>
    getAllModules(rootConfig ?? const {}).where((part) => part['type'] == 'weather').map((part) => part['config'] as Map);

class WeatherService {
  static const _noWeather = (weather: null, whyNot: 'weather_none');
  static const _worthless = Duration(hours: 12); // as in the backend

  final Ref ref;
  final _memories = PollMemories<WeatherAnswer>(() => PollTracker(maxBackoff: const Duration(minutes: 1)));

  WeatherService(this.ref);

  Future<WeatherAnswer> fetch(String question) async {
    try {
      final answer = await ref.read(backendClientProvider).getJson(resolveBackendBaseUrl(ref.read(configStreamProvider).value), question);
      return (weather: WeatherData.fromJson(answer as Map<String, dynamic>), whyNot: null);
    } on BackendException catch (error) {
      if (error.statusCode == 404) {
        return (weather: null, whyNot: 'weather_place_unknown');
      }
      rethrow;
    }
  }

  Stream<PollResult<WeatherAnswer>> watch(String question) {
    final memory = _memories.of(question);
    final now = ref.read(briefClockProvider);
    return pollWithLastGood<WeatherAnswer>(
      fetch: () => fetch(question),
      // The backend asks the weather service every 30 minutes at the most. Without weather its next answer can be a better one
      // at any time: the Wi-Fi is back, or somebody has entered the key.
      interval: () => Duration(minutes: memory.value?.weather == null ? 1 : 10),
      placeholder: () => _noWeather,
      memory: memory,
      now: now,
    ).map((result) => switch (result.value.weather?.at) {
          final at? when now().difference(at) >= _worthless => PollResult(_noWeather, result.stale),
          _ => result,
        });
  }
}

final weatherServiceProvider = Provider((ref) => WeatherService(ref));

/// One for each place. So other settings of the mirror do not load the weather again.
final weatherProvider = StreamProvider.autoDispose.family<PollResult<WeatherAnswer>, String?>((ref, question) => question == null
    ? Stream.value(const PollResult((weather: null, whyNot: 'weather_no_place')))
    : ref.watch(weatherServiceProvider).watch(question));
