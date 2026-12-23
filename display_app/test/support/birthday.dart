import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/festive/birthday/birthday.dart';
import 'package:mirrorial_display/main.dart';

import 'display.dart';

const mia = [{'name': 'Mia', 'day': '2027-03-14', 'turning': 9}];

/// The days before the 14th of March, with things to do on each of them.
FakeBackend partyBackend([List<Map<String, dynamic>> birthdays = mia]) => FakeBackend(
      card: cardOf(['> 16:00 Ben: Schwimmen / Handtuch und Badekappe mitnehmen', '19:00 Elternabend', '~ Morgen Regen'], until: DateTime(2028)),
      birthdays: birthdays,
      events: [
        for (final (title, day, hour) in [('Schwimmen', 11, 16), ('Oma Rosi', 12, 12), ('Zahnarzt', 13, 10), ('Kino', 14, 17)])
          {'id': title, 'title': title, 'start': DateTime(2027, 3, day, hour).toIso8601String(), 'end': DateTime(2027, 3, day, hour + 1).toIso8601String(), 'isAllDay': false},
      ],
    );

ProviderContainer containerOf(WidgetTester tester) => tester.widget<UncontrolledProviderScope>(find.byType(UncontrolledProviderScope)).container;

/// What the birthday draws, and nothing else of the mirror.
class Drawn {
  final ByteData _pixels;
  final int _width;

  Drawn(this._pixels, this._width);

  /// The place around everything that can be seen in [area].
  Rect? within(Rect area) {
    double? left, top, right, bottom;
    final height = _pixels.lengthInBytes ~/ 4 ~/ _width;
    for (var y = area.top.floor().clamp(0, height); y < area.bottom.ceil().clamp(0, height); y++) {
      for (var x = area.left.floor().clamp(0, _width); x < area.right.ceil().clamp(0, _width); x++) {
        if (_pixels.getUint8(4 * (y * _width + x) + 3) < 8) continue;
        left = left == null || x < left ? x.toDouble() : left;
        right = right == null || x + 1 > right ? x + 1.0 : right;
        top ??= y.toDouble();
        bottom = y + 1.0;
      }
    }
    return left == null ? null : Rect.fromLTRB(left, top!, right!, bottom!);
  }

  /// How bright it is in [area].
  double lightIn(Rect area) {
    var sum = 0;
    for (var y = area.top.floor(); y < area.bottom; y++) {
      for (var x = area.left.floor(); x < area.right; x++) {
        sum += _pixels.getUint8(4 * (y * _width + x)) + _pixels.getUint8(4 * (y * _width + x) + 1);
      }
    }
    return sum / (area.width * area.height);
  }
}

Future<Drawn> drawn(WidgetTester tester) async {
  final layer = find.descendant(of: find.byType(BirthdayLayer), matching: find.byType(RepaintBoundary)).first;
  final image = tester.renderObject<RenderRepaintBoundary>(layer).toImageSync();
  final pixels = (await tester.runAsync(() => image.toByteData()))!;
  final width = image.width;
  image.dispose();
  return Drawn(pixels, width);
}

/// The lines of all modules as they are written, and what they say. An icon is a letter of its font.
List<(Rect, String)> linesOf(WidgetTester tester) => [
      for (final word in find.descendant(of: find.byType(Mirror), matching: find.byType(RichText)).evaluate())
        if (word.renderObject case final RenderParagraph paragraph when paragraph.hasSize && !paragraph.size.isEmpty)
          for (final box in paragraph.getBoxesForSelection(TextSelection(baseOffset: 0, extentOffset: paragraph.text.toPlainText().length)))
            (MatrixUtils.transformRect(paragraph.getTransformTo(null), box.toRect().intersect(Offset.zero & paragraph.size)), paragraph.text.toPlainText()),
    ];

Future<void> watch(WidgetTester tester, Duration time) async {
  const step = Duration(milliseconds: 100);
  for (var passed = Duration.zero; passed < time; passed += step) {
    await tester.pump(step);
  }
}
