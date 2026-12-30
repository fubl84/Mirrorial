import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/widgets/weather_glyph.dart';

void main() {
  testWidgets('the rays stand around the sun, off its disc and inside the symbol', (tester) async {
    for (final progress in [0.0, 0.4, 0.75]) {
      await tester.pumpWidget(Center(child: WeatherGlyph(kind: 'clear', size: 100, progress: progress)));
      final middle = tester.getCenter(find.byType(WeatherGlyph));
      final parts = [
        for (final part in find.byType(DecoratedBox).evaluate())
          (box: part.renderObject! as RenderBox, middle: (part.renderObject! as RenderBox).localToGlobal((part.renderObject! as RenderBox).size.center(Offset.zero))),
      ];
      final [disc, ...rays] = parts;
      expect((disc.middle - middle).distance, closeTo(0, 0.01));
      expect(rays, hasLength(8));
      for (final ray in rays) {
        final away = (ray.middle - middle).distance;
        expect(away - ray.box.size.height / 2, greaterThan(disc.box.size.width / 2), reason: '$progress');
        expect(away + ray.box.size.height / 2, lessThan(50), reason: '$progress');
      }
    }
  });
}
