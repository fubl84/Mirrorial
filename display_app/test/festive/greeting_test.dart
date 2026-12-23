import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/greeting.dart';
import 'package:mirrorial_display/festive/lettering.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const place = Size(830, 330);

  test('the festive hand writes the names of Europe, and leaves the others to the font of the mirror', () {
    for (final name in ['Mia', 'Jürgen', 'Zoë', 'François', 'Søren', 'Łukasz', 'Škoda', 'Ana-Sofía', 'Groß', 'O’Neill', 'Xaver Quint', 'Çağla', 'Bjørn & Åsa'.replaceAll(' & ', ' ')]) {
      expect(Lettering.canWrite(name), isTrue, reason: name);
    }
    for (final name in ['Маша', '美雪', 'علي', 'Mia ♥']) {
      expect(Lettering.canWrite(name), isFalse, reason: name);
    }
  });

  for (final (text, crest) in [
    ('Frohe Weihnachten', null),
    ('Alles Gute, Mia!', '9'),
    ('Alles Gute\nJürgen', '104'),
    ('Happy Birthday\nMaximiliana-Sophie', ''),
    ('Alles Gute\nМаша', ''),
  ]) {
    test('"${text.replaceAll('\n', ' / ')}" keeps to its place, and says where its ink is', () async {
      final (:covers, :unit) = Greeting.measure(place, text, crest: crest);
      expect(unit, greaterThan(0.2), reason: 'it can be read');
      final greeting = Greeting(candleGold);
      addTearDown(greeting.dispose);
      Future<Set<Offset>> inkAt(double written) async {
        final recorder = PictureRecorder();
        greeting.paint(Canvas(recorder), place, 1, text, crest: crest, written: written);
        final picture = recorder.endRecording();
        final image = picture.toImageSync(place.width.ceil(), place.height.ceil());
        final pixels = (await image.toByteData())!;
        image.dispose();
        picture.dispose();
        return {
          for (var y = 0; y < place.height; y++)
            for (var x = 0; x < place.width; x++)
              if (pixels.getUint8(4 * (y * place.width.toInt() + x) + 3) > 150) Offset(x + 0.5, y + 0.5), // not the glow
        };
      }

      final whole = await inkAt(1);
      expect(whole.length, greaterThan(3000));
      expect(whole.where((point) => !covers.any((column) => column.inflate(6).contains(point))), isEmpty);
      expect(whole.every((point) => (Offset.zero & place).deflate(4).contains(point)), isTrue, reason: 'nothing is cut off');
      final half = await inkAt(0.5);
      expect(half.length, inExclusiveRange(whole.length * 0.2, whole.length * 0.8));
      expect(await inkAt(0), isEmpty);
    });
  }
}
