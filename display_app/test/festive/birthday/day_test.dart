import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/birthday/birthdays.dart';
import 'package:mirrorial_display/festive/birthday/cake.dart';
import 'package:mirrorial_display/festive/birthday/decoration.dart';
import 'package:mirrorial_display/festive/birthday/free_places.dart';
import 'package:mirrorial_display/festive/birthday/heap.dart';
import 'package:mirrorial_display/festive/birthday/hourly_show.dart';
import 'package:mirrorial_display/festive/birthday/party_day.dart';
import 'package:mirrorial_display/festive/birthday/presents.dart';
import 'package:mirrorial_display/festive/birthday/wishes.dart';
import 'package:mirrorial_display/festive/sprites.dart';
import 'package:mirrorial_display/festive/words.dart';

const _mirror = Rect.fromLTRB(0, 0, 1080, 1920);

/// The points that something was drawn on, every second one in each direction.
Future<List<Offset>> _inkOf(void Function(Canvas canvas) paint) async {
  final recorder = PictureRecorder();
  paint(Canvas(recorder));
  final picture = recorder.endRecording();
  final image = picture.toImageSync(_mirror.width.toInt(), _mirror.height.toInt());
  final pixels = (await image.toByteData())!;
  image.dispose();
  picture.dispose();
  return [
    for (var y = 0; y < _mirror.height; y += 2)
      for (var x = 0; x < _mirror.width; x += 2)
        if (pixels.getUint8(4 * (y * _mirror.width.toInt() + x) + 3) > 24) Offset(x + 0.5, y + 0.5),
  ];
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('the moment of the full hour', () {
    test('is at midnight and from 7 to 21 o\'clock, and takes some seconds', () {
      final minutes = [for (var minute = 0; minute < 1440; minute++) if (HourlyShow.at(DateTime(2027, 3, 14, 0, minute, 12)) != null) minute];
      expect(minutes, [0, for (var hour = 7; hour <= 21; hour++) 60 * hour]);
      expect(HourlyShow.at(DateTime(2027, 3, 14, 9, 59, 59)), isNull);
      expect(HourlyShow.at(DateTime(2027, 3, 14, 10))?.seconds, 0);
      expect(HourlyShow.at(DateTime(2027, 3, 14, 10).add(HourlyShow.length + const Duration(milliseconds: 1))), isNull);
    });

    test('waits at midnight until the mirror is dressed', () {
      expect([for (final second in [0, 9, 10, 12]) HourlyShow.at(DateTime(2027, 3, 14, 0, 0, second))?.seconds], [null, null, 0, 2]);
      expect(HourlyShow.at(DateTime(2027, 3, 14, 0, 0, 10).add(HourlyShow.length))?.seconds, 17);
    });

    test('begins and ends with all candles burning and the greeting written, and is dark in between', () {
      final end = HourlyShow.length.inMilliseconds / 1000;
      for (final turn in [0.0, 0.5, 1.0]) {
        expect([for (final seconds in [0.0, 6.0, end]) HourlyShow(seconds).flame(turn)], [1, 0, 1]);
      }
      expect([for (final seconds in [0.0, 6.0, end]) HourlyShow(seconds).greetingShown * HourlyShow(seconds).greetingWritten], [1, 0, 1]);
      expect(HourlyShow(HourlyShow.rockets.last + 3.5).greetingWritten, 0, reason: 'no spark flies through the letters');
    });
  });

  group('the greeting', () {
    const wide = Size(830, 330), low = Size(638, 118);
    List<Wish> wishes(List<Celebrated> today, {String locale = 'de', Size place = wide}) => wishesFor(today, locale, place, 1);

    test('has the age only when it may be shown, and only one that is right for all', () {
      expect(wishes(const [(name: 'Mia', turning: 9)]).single, (text: 'Alles Gute, Mia!', crest: '9'));
      expect(wishes(const [(name: 'Mia', turning: null)]).single.crest, '');
      expect(wishes(const [(name: 'Mia', turning: 9), (name: 'Ben', turning: 9)]).single.crest, '9');
      for (final others in const [null, 7]) {
        expect(wishes([(name: 'Mia', turning: 9), (name: 'Ben', turning: others)]).single.crest, '');
      }
    });

    test('is in the language of the mirror', () {
      expect(wishes(const [(name: 'Mia', turning: null), (name: 'Ben', turning: null)], locale: 'en').single.text, 'Happy Birthday\nMia and Ben');
      expect(wishes(const [(name: '', turning: null)], locale: 'en').single.text, matches(r'^Happy\sBirthday$'));
      expect(wishes(const [(name: '', turning: null)]).single.text, matches(r'^Alles Gute\szum Geburtstag$'));
    });

    test('has the words alone in a low place, so that they can be read', () => expect(wishes(const [(name: 'Mia', turning: 9)], place: low).single, (text: 'Alles Gute, Mia!', crest: null)));

    test('takes turns: it is written, stays, and fades for the next one', () {
      final start = DateTime(2027, 3, 14);
      Turn after(double seconds, int count) => turnAt(start.add(Duration(milliseconds: (1000 * seconds).round())), start, count);
      expect(after(20, 1), (which: 0, written: 1.0, shown: 1.0));
      expect([for (final seconds in [20.0, 60.0, 110.0, 150.0]) after(seconds, 3).which], [0, 1, 2, 0]);
      expect(after(45.5, 3), (which: 0, written: 1.0, shown: 0.5));
      expect(after(48, 3).written, inExclusiveRange(0.2, 0.8));
      expect(after(60, 3).written, 1);
    });
  });

  test('the cake has the age as a candle, or candles without a number', () {
    String digits(int? age) => Cake.candles(age).map((candle) => candle.digit ?? '').join();
    expect([digits(9), digits(45), digits(104)], ['9', '45', '104']);
    expect(digits(null), '');
    expect(Cake.candles(null).length, greaterThanOrEqualTo(3));
  });

  test('the cake goes to the module with the best room when its own is full of words', () {
    const brief = (type: 'daily_brief', place: Rect.fromLTRB(16, 300, 1064, 560));
    const weather = (type: 'weather', place: Rect.fromLTRB(16, 20, 1064, 280)), calendar = (type: 'calendar', place: Rect.fromLTRB(16, 600, 1064, 1500));
    Wearer hasCake(List<Rect> words) =>
        dress(const [weather, brief, calendar], FreePlaces(_mirror, words), 1).singleWhere((worn) => worn.kind == Kind.cake).module;

    expect(hasCake(const []), brief);
    // Between the days of the weather there is a gap for a small one.
    expect(hasCake([brief.place, const Rect.fromLTRB(16, 20, 640, 280), const Rect.fromLTRB(850, 20, 1064, 280)]), calendar);
  });

  // The bounds are tight, because every empty pixel is painted, too.
  test('no drawing is cut off', () async {
    const module = (type: 'x', place: Rect.fromLTRB(16, 300, 1064, 700));
    final sprites = <String, Sprite>{
      for (final kind in Kind.values)
        for (final (look, age) in const [(0, 9), (1, 45), (2, null)])
          if (kind.at(module, const FreePlaces(_mirror, []), 1, look: look, age: age) case final decoration?)
            for (final MapEntry(:key, :value) in decoration.sprites.entries) '${kind.name} $look $key': value,
      for (final (:present, foot: _, shelf: _, isOnTop: _) in Heap.on(const [(room: Rect.fromLTRB(0, 0, 900, 90), side: 1)]).presents)
        '${present.wrap} ${present.width}': Sprite(present.bounds, (canvas) => paintPresent(canvas, present)),
    };
    for (final MapEntry(key: name, value: sprite) in sprites.entries) {
      final middle = const Offset(400, 400) - sprite.bounds.center, place = sprite.bounds.shift(middle).inflate(0.5);
      final ink = await _inkOf((canvas) {
        canvas.translate(middle.dx, middle.dy);
        sprite.draw(canvas);
      });
      expect(ink, isNotEmpty, reason: name);
      expect(ink.where((point) => !place.contains(point)), isEmpty, reason: name);
    }
  });

  // Where a decoration may hang is found with what it covers, so it must not go beyond that.
  group('it keeps to what it covers, whatever moves:', () {
    const module = (type: 'x', place: Rect.fromLTRB(16, 800, 1064, 1200));

    for (final kind in Kind.values.where((kind) => kind != Kind.cake)) {
      test(kind.name, () async {
        final decoration = kind.at(module, const FreePlaces(_mirror, []), 1)!;
        final sheet = SpriteSheet<(Decoration, Object)>({for (final MapEntry(:key, :value) in decoration.sprites.entries) (decoration, key): value});
        addTearDown(sheet.dispose);
        final batch = SpriteBatch(decoration.most), seen = <int>[];
        for (final (seconds, show) in const [(0.0, null), (7.3, null), (13.1, null), (40.0, HourlyShow(3.3)), (41.0, HourlyShow(3.8))]) {
          final ink = await _inkOf((canvas) {
            batch.clear();
            decoration.add(Props(sheet, batch, decoration, 1), seconds, show);
            final strings = Path();
            decoration.addStrings(strings, seconds, show);
            canvas.drawPath(strings, Paint()..style = PaintingStyle.stroke);
            batch.draw(canvas, sheet.image);
          });
          seen.add(ink.length);
          final covers = [for (final place in decoration.covers) place.inflate(3)];
          expect(ink.where((point) => !covers.any((place) => place.contains(point))), isEmpty, reason: 'after $seconds s, $show');
        }
        expect(seen, anyElement(greaterThan(100)));
      });
    }

    test('the cake with the mouse', () async {
      final party = PartyDay();
      addTearDown(party.dispose);
      const room = DayRoom(mirror: Size(1080, 1920), modules: [module], greeting: Rect.fromLTRB(16, 1500, 1064, 1900));
      final hour = DateTime(2027, 3, 14, 10);
      void paint(Canvas canvas, Duration passed) => party.paint(canvas, room, 100 + passed.inMilliseconds / 1000,
          now: hour.add(passed), words: WordPlaces(), today: const [(name: 'Mia', turning: 12)], locale: 'de', isSnowing: true);
      for (final second in [-9, -6]) {
        await _inkOf((canvas) => paint(canvas, Duration(seconds: second)));
      }
      final cake = party.worn.single.decoration;
      expect(cake.covers.single.bottom, lessThanOrEqualTo(module.place.bottom));
      for (var tenth = 0; tenth < 120; tenth += 3) {
        final ink = await _inkOf((canvas) => paint(canvas, Duration(milliseconds: 100 * tenth)));
        expect(ink.where((point) => point.dy < 1400 && !cake.covers.single.inflate(3).contains(point)), isEmpty, reason: 'after ${tenth / 10} s');
      }
    });
  });
}
