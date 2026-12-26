import 'package:intl/intl.dart';

String resolveDisplayLocale(Map<String, dynamic>? rootConfig) {
  final configured = rootConfig?['system']?['displayLocale']?.toString().trim().toLowerCase();
  return configured == 'de' ? 'de' : 'en';
}

bool resolveUse24HourFormat(Map<dynamic, dynamic>? moduleConfig, Map<String, dynamic>? rootConfig) {
  final moduleFormat = moduleConfig?['format']?.toString().trim();
  if (moduleFormat == '12h' || moduleFormat == '24h') {
    return moduleFormat == '24h';
  }

  final systemFormat = rootConfig?['system']?['timeFormat']?.toString().trim();
  return systemFormat != '12h';
}

String formatClockTime(DateTime value, String locale, {required bool use24HourFormat, bool includeSeconds = false}) {
  final pattern = use24HourFormat
      ? (includeSeconds ? 'HH:mm:ss' : 'HH:mm')
      : (includeSeconds ? 'hh:mm:ss a' : 'hh:mm a');
  return DateFormat(pattern, locale).format(value);
}

String formatLongDate(DateTime value, String locale) => DateFormat('EEEE, d MMMM', locale).format(value);

String formatShortWeekday(DateTime value, String locale) => DateFormat('EEE', locale).format(value).toUpperCase();

String formatMonthDay(DateTime value, String locale) => DateFormat('d MMM', locale).format(value);

String formatCalendarDate(DateTime value, String locale) => DateFormat('E, d MMM', locale).format(value);

/// "Wed, 6 Jan", "Mi., 6. Jan."
String formatDayAhead(DateTime value, String locale) => DateFormat(locale == 'de' ? 'EEE, d. MMM' : 'EEE, d MMM', locale).format(value);

String translateDisplayLabel(String key, String locale) {
  const labels = {
    'en': {
      'upcoming_events': 'Upcoming Events',
      'no_upcoming_events': 'No upcoming events',
      'all_day': 'All day',
      'today': 'Today',
      'tomorrow': 'Tomorrow',
      'forecast': 'Forecast',
      'feels_like': 'Feels like',
      'weather_clear': 'Clear',
      'weather_partly_cloudy': 'Partly cloudy',
      'weather_cloudy': 'Cloudy',
      'weather_fog': 'Fog',
      'weather_rain': 'Rain',
      'weather_rain_showers': 'Rain showers',
      'weather_snow': 'Snow',
      'weather_snow_showers': 'Snow showers',
      'weather_storm': 'Storm',
      'weather_no_place': 'No place for the weather yet',
      'weather_place_unknown': 'Place not found',
      'weather_none': 'No weather at the moment',
      'updated': 'Updated',
      'stale_data_from': 'Data from',
      'stale_no_connection': 'No connection',
      'ha_waiting': 'Waiting for Home Assistant',
      'ha_refused': 'Home Assistant refuses the token',
      'ha_not_found': 'Not in Home Assistant',
      'ha_unavailable': 'Not available',
      'ha_off': 'Home Assistant is switched off',
      'ha_no_tiles': 'No tiles yet',
      'more': 'more',
      'bins_none': 'No collection coming up',
      'hours_none': 'No events in the next hours',
      'departures_no_stop': 'No stop chosen yet',
      'departures_none': 'No departures in the next hours',
      'departures_in': 'in # min',
      'departures_now': 'now',
      'departures_cancelled': 'cancelled',
      'departures_planned': 'planned',
      'departures_all_planned': 'Times from the timetable',
      'departures_platform': 'Pl. #',
      'event': 'event',
      'events': 'events',
      'travel_update': 'Travel update',
      'travel_no_ways': 'No routes yet',
      'week_view': 'Week',
      'no_events': 'No events',
      'travel_car': 'Car',
      'travel_bike': 'Bike',
      'travel_walk': 'Walk',
      'travel_transit': 'Transit',
      'travel_on_time': 'On time',
      'travel_estimated': 'Estimated',
      'travel_check_route': 'Check route',
      'travel_provider_needed': 'Provider needed',
      'travel_traffic_delay': 'traffic',
      'transit_bus': 'Bus',
      'transit_tram': 'Tram',
      'transit_tube': 'Tube',
      'transit_suburban_train': 'Suburban',
      'transit_train': 'Train',
      'transit_ferry': 'Ferry',
      'merry_christmas': 'Merry Christmas',
    },
    'de': {
      'upcoming_events': 'Nächste Termine',
      'no_upcoming_events': 'Keine anstehenden Termine',
      'all_day': 'Ganztägig',
      'today': 'Heute',
      'tomorrow': 'Morgen',
      'forecast': 'Vorhersage',
      'feels_like': 'Gefühlt',
      'weather_clear': 'Klar',
      'weather_partly_cloudy': 'Leicht bewölkt',
      'weather_cloudy': 'Bewölkt',
      'weather_fog': 'Nebel',
      'weather_rain': 'Regen',
      'weather_rain_showers': 'Regenschauer',
      'weather_snow': 'Schnee',
      'weather_snow_showers': 'Schneeschauer',
      'weather_storm': 'Gewitter',
      'weather_no_place': 'Noch kein Ort für das Wetter',
      'weather_place_unknown': 'Ort nicht gefunden',
      'weather_none': 'Kein Wetter im Moment',
      'updated': 'Aktualisiert',
      'stale_data_from': 'Stand',
      'stale_no_connection': 'Keine Verbindung',
      'ha_waiting': 'Warte auf Home Assistant',
      'ha_refused': 'Home Assistant lehnt den Zugang ab',
      'ha_not_found': 'Nicht in Home Assistant',
      'ha_unavailable': 'Nicht erreichbar',
      'ha_off': 'Home Assistant ist ausgeschaltet',
      'ha_no_tiles': 'Noch keine Tiles',
      'more': 'weitere',
      'bins_none': 'Keine Abholung in Sicht',
      'hours_none': 'Keine Termine in den nächsten Stunden',
      'departures_no_stop': 'Noch keine Haltestelle gewählt',
      'departures_none': 'Keine Abfahrten in den nächsten Stunden',
      'departures_in': 'in # Min.',
      'departures_now': 'jetzt',
      'departures_cancelled': 'fällt aus',
      'departures_planned': 'Plan',
      'departures_all_planned': 'Zeiten laut Fahrplan',
      'departures_platform': 'Gl. #',
      'event': 'Termin',
      'events': 'Termine',
      'travel_update': 'Reise-Update',
      'travel_no_ways': 'Noch keine Wege',
      'week_view': 'Woche',
      'no_events': 'Keine Termine',
      'travel_car': 'Auto',
      'travel_bike': 'Rad',
      'travel_walk': 'Zu Fuß',
      'travel_transit': 'ÖPNV',
      'travel_on_time': 'Pünktlich',
      'travel_estimated': 'Geschätzt',
      'travel_check_route': 'Route prüfen',
      'travel_provider_needed': 'Anbieter nötig',
      'travel_traffic_delay': 'Verkehr',
      'transit_bus': 'Bus',
      'transit_tram': 'Tram',
      'transit_tube': 'U-Bahn',
      'transit_suburban_train': 'S-Bahn',
      'transit_train': 'Zug',
      'transit_ferry': 'Fähre',
      'merry_christmas': 'Frohe Weihnachten',
    },
  };

  final languagePack = labels[locale] ?? labels['en']!;
  return languagePack[key] ?? labels['en']![key] ?? key;
}
