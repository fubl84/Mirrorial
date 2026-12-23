import 'dart:ui';

/// A round white light with a soft rim, drawn once. Every light and every flake is this picture in another colour.
Image drawSpark(int pixels) {
  final recorder = PictureRecorder();
  final center = Offset(pixels / 2, pixels / 2);
  Canvas(recorder).drawCircle(
    center,
    pixels / 2,
    Paint()
      ..shader = Gradient.radial(
        center,
        pixels / 2,
        const [Color(0xFFFFFFFF), Color(0xFFFFFFFF), Color(0x40FFFFFF), Color(0x00FFFFFF)],
        const [0, 0.22, 0.42, 1],
      ),
  );
  final picture = recorder.endRecording();
  final image = picture.toImageSync(pixels, pixels);
  picture.dispose();
  return image;
}

const sparkRect = Rect.fromLTWH(0, 0, 64, 64);

RSTransform sparkAt(Offset center, double width) => RSTransform.fromComponents(
      rotation: 0,
      scale: width / sparkRect.width,
      anchorX: sparkRect.width / 2,
      anchorY: sparkRect.height / 2,
      translateX: center.dx,
      translateY: center.dy,
    );
