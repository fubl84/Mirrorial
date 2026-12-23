import 'dart:ui';

/// Draws one moment. The same [seconds] give the same picture, however often it is asked for.
typedef FestivePaint = void Function(Canvas canvas, Size size, double seconds);

/// How Christmas looks. The classes behind it are in looks/<name>/ and know nothing of settings, days and time zones.
class ChristmasLook {
  /// A string of lights across the full width.
  final FestivePaint lights;

  /// Snow on the whole mirror, behind all words.
  final FestivePaint snow;

  final void Function(Size size) _prepareScene;
  final FestivePaint _scene;
  final VoidCallback _dispose;
  Size? _prepared;

  /// [prepareScene] draws what stands still in the scene once, for a size, and keeps it. [dispose] gives back everything
  /// that is kept.
  ChristmasLook({
    required this.lights,
    required this.snow,
    required void Function(Size size) prepareScene,
    required FestivePaint scene,
    required VoidCallback dispose,
  })  : _prepareScene = prepareScene,
        _scene = scene,
        _dispose = dispose;

  /// The landscape along the bottom.
  void scene(Canvas canvas, Size size, double seconds) {
    if (_prepared != size) {
      _prepareScene(size);
      _prepared = size;
    }
    _scene(canvas, size, seconds);
  }

  void dispose() => _dispose();
}
