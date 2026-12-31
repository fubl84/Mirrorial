import 'package:flutter_test/flutter_test.dart';

import 'support/air.dart';
import 'support/display.dart';
import 'support/layouts.dart';
import 'support/pictures.dart';
import 'support/times.dart';

/// Pollen, UV and air as pictures for people: SHOTS=<folder> flutter test test/air_pictures_test.dart. Without it, nothing.
void main() {
  setUpAll(prepareDisplay);

  final skip = pictureFolder == null;
  final states = <String, Map<String, dynamic>>{
    'all': airOf(everythingRaised),
    'high': airOf([raised('birch'), uv(7, 13)]),
    'one': airOf([raised('grass', 'moderate')]),
    'summer': airOf([raised('grass', 'moderate'), uv(4, 13)]),
    'calm': airOf([]),
    'far': airOf([uv(9, 12), raised('air', 'very_poor')], hasPollen: false),
    'far-calm': airOf([], hasPollen: false),
    'old': airOf([raised('birch'), uv(7, 13)], isOld: true, at: DateTime(2026, 4, 17, 23, 40)),
  };

  for (final locale in ['de', 'en']) {
    for (final MapEntry(key: name, value: air) in states.entries) {
      for (final (w, h) in [(12, 6), (24, 8), (8, 4)]) {
        testMirror('$name $w x $h $locale', skip: skip, (tester) async {
          await loadIcons();
          await hangAir(tester, AirBackend(air), part: airPart(w, h), locale: locale);
          await savePicture(tester, '$name-$w-$h-$locale');
        });
      }
    }
    testMirror('on a whole mirror $locale', skip: skip, (tester) async {
      await loadIcons();
      final config = familyMirror(portrait, locale: locale);
      final grid = config['gridLayout'] as Map;
      final parts = grid['modules'] = <Map<String, dynamic>>[
        for (final part in grid['modules'] as List) if (part['type'] != 'calendar') {...part as Map<String, dynamic>},
        {...airPart(12, 6), 'y': 40},
      ];
      for (final part in parts) {
        if (part['type'] == 'weather') part['config'] = {...part['config'] as Map, 'lat': 52.52, 'lon': 13.41};
      }
      await pumpMirror(tester, AirBackend(states['high'], card: cardOf(['08:10 Jonas: Schule'], until: april.add(const Duration(hours: 1)))), config: config, size: portrait, clock: clockFrom(tester, april), weather: weatherOf('partly_cloudy'));
      await savePicture(tester, 'mirror-$locale');
    });
  }
  testMirror('at night, with the light down', skip: skip, (tester) async {
    await loadIcons();
    final config = withTimes({'gridLayout': {'columns': 24, 'rows': 48, 'gap': 8, 'modules': [airPart(12, 6), {...inBerlin, 'x': 12, 'w': 8}]}, 'system': {'displayLocale': 'de'}, 'theme': {'fontSizeBase': 16}}, light: 30, seen: {'air': always});
    await pumpMirror(tester, AirBackend(states['high']), config: config, size: portrait, clock: clockFrom(tester, DateTime(2026, 4, 18, 22, 30)));
    await savePicture(tester, 'night-12-6-de');
  });
}
