# Building a new kind of tile

A module is one kind of tile on the mirror: the clock, the weather, the calendar. The display is a compiled Flutter app, so a new module is a Dart widget that is built into it. The settings page needs one entry in a table and a few words. Everything else on the page, for example adding, moving, undo and the menu, works for a new module without a change.

This guide builds a small example, a tile with a greeting. The type of the module is `greeting` in every step.

## 1. The widget

Create `display_app/lib/widgets/modules/greeting_module.dart`:

```dart
import 'package:flutter/material.dart';

class GreetingModule extends StatelessWidget {
  final Map<String, dynamic> config;

  const GreetingModule({super.key, required this.config});

  @override
  Widget build(BuildContext context) => FittedBox(
        fit: BoxFit.scaleDown,
        child: Text('${config['words'] ?? ''}', style: Theme.of(context).textTheme.displayMedium),
      );
}
```

- `config` has the settings of this tile.
- Take text styles and colours from the theme. They follow the colours and the text size that the family has chosen.
- The user can make every tile smaller or larger, so the content has to fit into any size. `layoutData` in the registry has the size in pixels.
- A tile that often has nothing to say, as the daily brief and the notes, takes no attention then: `seenNow` in `display_app/lib/layout/layout_helpers.dart` leaves it out, also as a slide.
- Draw only when something has changed. A Raspberry Pi Zero 2 W gets warm from an animation that never ends. `display_app/test/still_mirror_test.dart` measures how often the mirror draws.

## 2. The registry of the display

Import the file in `display_app/lib/module_registry.dart` and add a case:

```dart
    case 'greeting':
      return GreetingModule(config: config);
```

## 3. What it stores

Add an entry to `TYPES` in `backend/src/settings/moduleTypes.js`:

```js
  greeting: {
    config: group({ words: text('Good morning', { most: 60 }) }),
    size: { portrait: [12, 6], landscape: [10, 5] },
    smallest: { portrait: [6, 3], landscape: [5, 2] },
    seen: NOT_AT_NIGHT,
  },
```

- `config` says which settings there are, what they are at first and which values are allowed. The backend refuses everything else. `schema.js` in the same folder has `text`, `number`, `flag`, `choice`, `list` and `group`.
- `size` is the size of a new tile, `smallest` is where the handle stops. Both are in cells of the grid, 24 x 48 upright and 30 x 20 sideways.
- `seen` says at which times of day a new tile is seen, when the household uses times of day. A tile that is not seen is not in the widget tree, so its timers stop.

Add the same type to `moduleTypes` in `backend/test/fixtures/contract/settings.json`. That file is the example of what the backend tells the page, and a test compares the two.

A key or a password does not belong in `config`. Keys have their own store, `backend/src/settings/secrets.js`, and are never sent to the browser.

## 4. The settings page

**One entry in `MODULES`** in `remote_ui/src/modules/index.js`:

```jsx
  greeting: { icon: Hand, Form: GreetingForm, summary: ({ words }) => words },
```

- `icon` is a picture from [lucide-react](https://lucide.dev/icons/).
- `Form` is what stands next to the live picture. For the greeting it is one field, in `remote_ui/src/modules/forms.jsx`:

  ```jsx
  export const GreetingForm = ({ path }) => <TextField path={`${path}/words`} />;
  ```

  A field only needs its path. It then reads the draft, shows the label, says that it is not saved and shows an error of the backend. All fields are in `remote_ui/src/ui/fields.jsx`.
- `summary` is one line for lists of tiles.
- `Details` is optional. It gives a module with many settings a page of its own, as **Routes** has. Its sentence under the title is `sub` in the texts.

**Its words**, in German and in English, in `remote_ui/src/texts/modules.de.js` and `modules.en.js`:

```js
  types: { /* ... */ greeting: 'Greeting' },
  about: { /* ... */ greeting: 'A few kind words' },
```

**One row for each setting** in `remote_ui/src/settings/homes.js`. It says where the setting stands and what it is called, so that the menu, *Last changes* and an error can lead to it:

```js
  ['/modules/{greeting}/config/words', 'mirror/$1', 'words'],
```

The label `words` goes under `settings` in `remote_ui/src/texts/mirror.de.js` and `mirror.en.js`.

## 5. Test it

```bash
(cd backend && npm test)
(cd remote_ui && npm run lint && npm test)
./scripts/check_display.sh
```

The tests of the page fail while a setting has no row in `homes.js` or a word is missing in one of the two languages. `remote_ui/test/pages/newPart.test.js` adds a module like this one to the real page, puts it on the mirror and saves it.

To see it, run `npm run build` in `remote_ui/` and then `./scripts/build_preview.sh`. The live picture is the same Flutter app as the mirror, so it draws your widget with the values that you type. On a Mac `./scripts/run_mac.sh` starts the display itself.

## 6. Bring it to the mirror

Commit, build the archive and update the mirror, as in [Update](./README.md#3-update) of the README. A Raspberry Pi Zero 2 W has too little memory to build it itself. Afterwards the module is under **Mirror**, behind the button for a new tile.

## A message over the whole mirror

A module can show a short message on top of everything:

```dart
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../services/event_bus.dart';

// In a ConsumerWidget. A message of the kind generalInfo stays until ref.read(eventBusProvider.notifier).clear().
ref.read(eventBusProvider.notifier).emit(
  SystemEvent(type: SystemEventType.calendarAlert, message: 'The guests are here'),
);
```
