import 'package:flutter/painting.dart';

import 'display.dart';

const portrait = Size(1080, 1920);
const landscape = Size(1920, 1080);

Map<String, dynamic> mirrorOf(int columns, int rows, List<(String, int, int, int, int)> modules, {num gap = 16}) => {
      'system': {'displayLocale': 'de'},
      'gridLayout': {
        'columns': columns,
        'rows': rows,
        'gap': gap,
        'modules': [
          for (final (type, x, y, w, h) in modules)
            {'type': type, 'x': x, 'y': y, 'w': w, 'h': h, if (type == 'weather') 'config': {'displayName': 'Musterstadt'}},
        ],
      },
    };

/// Ways in which a family may hang its modules, for everything that must fit on all of them.
final layouts = <String, (Map<String, dynamic>, Size)>{
  'the hall': (hallMirror(), portrait),
  'the calendar in one corner': (mirrorOf(4, 8, [('clock', 0, 0, 2, 2), ('weather', 2, 0, 2, 2), ('daily_brief', 0, 2, 4, 3), ('calendar', 0, 5, 2, 3)]), portrait),
  'the clock at the bottom': (mirrorOf(4, 8, [('weather', 0, 0, 4, 2), ('calendar', 0, 2, 4, 5), ('clock', 0, 7, 4, 1)]), portrait),
  'no clock': (mirrorOf(4, 8, [('daily_brief', 0, 0, 4, 3), ('calendar', 0, 3, 4, 5)]), portrait),
  'the clock beside a tall calendar': (mirrorOf(4, 8, [('calendar', 0, 0, 2, 8), ('weather', 2, 0, 2, 2), ('clock', 2, 3, 2, 2)]), portrait),
  'only a calendar over everything': (mirrorOf(1, 1, [('calendar', 0, 0, 1, 1)]), portrait),
  'no gaps': (mirrorOf(4, 8, [('clock', 0, 0, 4, 1), ('daily_brief', 0, 1, 4, 3), ('calendar', 0, 4, 4, 4)], gap: 0), portrait),
  'landscape': (mirrorOf(6, 4, [('clock', 0, 0, 2, 1), ('weather', 2, 0, 4, 2), ('daily_brief', 0, 1, 2, 2), ('calendar', 0, 3, 6, 1)]), landscape),
  'landscape, fine grid': (mirrorOf(48, 24, [('clock', 0, 0, 20, 5), ('weather', 20, 0, 28, 12), ('daily_brief', 0, 5, 20, 10), ('calendar', 0, 15, 48, 9)]), landscape),
};
