import 'dart:ui';

import '../greeting.dart';
import 'birthdays.dart';

/// What is written, and what stands below it: the age, an ornament of its own when that is empty, or as good as nothing with null.
typedef Wish = ({String text, String? crest});

/// The wishes for everybody whose birthday it is: one for all of them when it can be read in a place of this size, else one
/// for each. A name gets a line of its own when it is larger that way.
/// [unit] is a pixel of a mirror 1080 wide.
List<Wish> wishesFor(List<Celebrated> today, String locale, Size place, double unit, {String? font}) {
  final isGerman = locale == 'de';
  final wish = isGerman ? 'Alles Gute' : 'Happy Birthday';
  final named = [for (final person in today) if (person.name.isNotEmpty) person];
  if (named.isEmpty) return [_larger(isGerman ? ['Alles Gute\nzum Geburtstag', 'Alles Gute zum Geburtstag'] : ['Happy\nBirthday', 'Happy Birthday'], '', place, font).wish];

  ({Wish wish, double unit}) wishFor(String names, int? age) => _larger(['$wish\n$names', '$wish, $names!'], age == null ? '' : '$age', place, font);
  final names = [for (final person in named) person.name];
  final all = wishFor(names.length == 1 ? names.single : '${names.sublist(0, names.length - 1).join(', ')} ${isGerman ? 'und' : 'and'} ${names.last}', ageOf(named));
  const readable = 0.34; // a small letter is 34 pixels high then
  return named.length == 1 || all.unit >= readable * unit ? [all.wish] : [for (final (:name, :turning) in named) wishFor(name, turning).wish];
}

({Wish wish, double unit}) _larger(List<String> texts, String crest, Size place, String? font) {
  ({Wish wish, double unit}) measured(String text, String? crest) => (wish: (text: text, crest: crest), unit: Greeting.measure(place, text, crest: crest, font: font).unit);
  final best = [for (final text in texts) measured(text, crest)].reduce((a, b) => b.unit > 1.06 * a.unit ? b : a);
  // In a low place the words need all of the height. The age is on the cake, too.
  final alone = measured(texts.last, null);
  return alone.unit > 1.25 * best.unit ? alone : best;
}

/// Which of several greetings is on the mirror: one fades, then the next one is written.
typedef Turn = ({int which, double written, double shown});

/// The turn at a time, when [count] greetings take turns since [start].
Turn turnAt(DateTime now, DateTime start, int count) {
  const each = 45.0, fade = 1.0, writes = 4.6;
  final seconds = now.difference(start).inMicroseconds / Duration.microsecondsPerSecond;
  if (count < 2 || seconds < 0) return (which: 0, written: 1, shown: 1);
  final turn = seconds ~/ each, since = seconds % each;
  return since < fade
      ? (which: (turn + count - 1) % count, written: 1, shown: 1 - since / fade)
      : (which: turn % count, written: ((since - fade) / writes).clamp(0.0, 1.0), shown: 1);
}
