# Mirrorial Display

The display app is a Flutter project.

## Local verification

From the repository root, use the wrapper scripts instead of calling `flutter` directly:

```bash
./scripts/flutterw.sh --version
./scripts/check_display.sh
```

If the wrapper cannot find a Flutter SDK, follow [../FLUTTER_SETUP.md](../FLUTTER_SETUP.md).

## Fonts

`fonts/` holds the three weights that the display uses of each font that can be chosen: Roboto (Apache License 2.0), Inter, Open Sans and Montserrat (SIL Open Font License 1.1). They are part of the bundle, so the display needs no internet for them, also at the first start after an update. They are the files that `google_fonts` would download. A new font in the settings page needs its three files here, and `test/fonts_test.dart` checks that.

## Picture for the settings page

`lib/preview_main.dart` starts the same app in a frame of the settings page. There it gets settings and data from the page, and never talks to the network itself. `../scripts/build_preview.sh` builds it, `../remote_ui/test/livePicture.test.js` tests it in a browser.

## Pictures of the brief

`test/goldens/` holds pictures of the daily brief with this font. They are compared on Linux x64 with Flutter 3.38.4, the version of `scripts/build_display.sh`, and skipped everywhere else. After a wanted change, draw them again and look at each one:

```bash
cd display_app && ../scripts/flutterw.sh test --update-goldens test/brief_golden_test.dart
```

## Festive days

`lib/festive/` holds the Christmas mode and, in `birthday/`, the birthdays. `season.dart` knows the days of Christmas, `room.dart` the places, `festive.dart` the layers. On all other days there is no layer and no timer of its own.

How it looks is in `lib/festive/looks/<name>/`: `night_village` (a village in the moonlight, the usual one) and `paper_lantern` (cut paper with light behind it). A look is a `ChristmasLook` (`look.dart`): it draws a moment in seconds, always the same picture for the same second. `festive.christmas.look` chooses one, `christmasLookProvider` in `festive.dart` makes it, and nothing of the other one is drawn or kept. Its pictures are drawn unseen, then it fades in.

Christmas Eve is in `eve.dart`: how far the tree is lit (`tree_glow.dart`) and the greeting is written, by the time since six o'clock. A look keeps its landscape twice on that day, dark and lit, and `strips.dart` goes over from one to the other in rows. The words are drawn by a pen in `lettering.dart`, not with a font (`alphabet.dart` has all its letters), and `greeting.dart` writes them. All of it is prepared before six. `test/festive/pictures.dart` draws the pictures and the film of the moment.

A birthday has its own provider and its own layer, because it can fall on Christmas (`birthday/birthday.dart`). The backend sends the next birthday of everybody, and the display counts the days with its own clock (`birthdays.dart`). Every visit of a guest has its fixed time (`countdown.dart`), so after a restart the same presents stand in the same places. `heap.dart` says where they stand, `visits.dart` how a guest moves, and `party_table.dart` measures the room from the words that are on the clock and draws. The presents, the guests and the glints are one kept picture, the line above them is another. It draws 5 pictures a second, and 15 while a guest is there. `test/birthday_mirror_test.dart` looks at every word on nine layouts, and `test/festive/birthday/pictures.dart` draws the pictures and the films.

The birthday itself is `party_day.dart`. `decoration.dart` has the six decorations. `Kind.favourite` names the module that gets each one first, and `dress` gives every module another one. A decoration says what it `covers`, and with all its movements it stays inside (`test/festive/birthday/day_test.dart` looks at the pixels). `PartyDay` asks for the lines of all modules once a second. When a line comes near a decoration, that one fades and `dress` runs again. It remembers for ten minutes where words were, so a page that turns finds its place free. `hourly_show.dart` is the timetable of the full hour, `fireworks.dart` draws the rockets, and `wishes.dart` chooses the words and whose turn it is. All decorations are one kept picture and one draw call. `test/festive/birthday/cost_test.dart` counts calls and pixels, `test/birthday_party_test.dart` hangs the day on the nine layouts, with and without Christmas.

Without `festive.animations` nothing of this moves, and that is the usual setting: the moving picture has hung the graphics chip of a Pi Zero 2 W. `festiveMovesProvider` in `festive.dart` decides it, also for a try-out. Then a look is drawn once, for the second `stillMoment`, and there is no snow. On Christmas Eve a timer changes the tree and the greeting. A birthday draws one picture in two seconds, because its decorations still have to make room for words. `test/festive_still_test.dart` counts the pictures.

What moves on the mirror moves with `lib/services/slow_clock.dart` and not with an `AnimationController` that repeats: every picture is the whole screen, and `test/still_mirror_test.dart` counts them.

## macOS development

```bash
./scripts/run_mac.sh
```

That starts the backend, the Remote UI, and the Flutter macOS display app.
