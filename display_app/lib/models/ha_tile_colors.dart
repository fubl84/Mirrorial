import 'dart:math' as math;
import 'dart:ui';

/// What a tile says without a word: a thing is on, it is off, or it has a value like a temperature.
enum HATileTone { on, off, value }

/// The colours of one tile. remote_ui/src/components/homeassistant/tileColors.js works them out in the same way for the
/// preview in the admin, and test/ha_tiles.json holds both to the same results.
class HATileColors {
  /// Name and value.
  final Color ink;

  /// Icon, dot and state.
  final Color accent;

  /// Behind the icon and the state.
  final Color badge;
  final Color border;
  final Color top;
  final Color bottom;

  const HATileColors({
    required this.ink,
    required this.accent,
    required this.badge,
    required this.border,
    required this.top,
    required this.bottom,
  });

  /// A tile in the colour [own]. On, the tile is filled with it. Off, it is nearly black and only its icon has the colour.
  /// A value stands on a dark shade. The text is black or white, whatever is easier to read, and everything else moves
  /// away from it. A colour that is too dark is made lighter, so that a tile that is on never looks like one that is off.
  /// The numbers are a little above those of WCAG 2.2, 4.5 for text and 3 for on and off, because the parts are rounded.
  factory HATileColors.of(Color own, HATileTone tone) {
    final off = _mix(_black, own, 0.12);
    final base = switch (tone) {
      HATileTone.on => _lighten(own, against: off, atLeast: 3.1),
      HATileTone.off => off,
      HATileTone.value => _mix(_black, own, 0.4),
    };
    final ink = contrastBetween(_white, base) >= contrastBetween(_black, base) ? _white : _black;
    final shade = _mix(base, ink == _white ? _black : _white, 0.25);
    return HATileColors(
      ink: ink,
      accent: tone == HATileTone.on ? ink : _lighten(own, against: base, atLeast: 4.6),
      badge: shade,
      border: _mix(base, own, 0.4),
      top: base,
      bottom: shade,
    );
  }

  static const standardOn = HATileColors(
    ink: _white,
    accent: Color(0xFF86EFAC),
    badge: Color(0x2986EFAC),
    border: Color(0x3334D399),
    top: Color(0xCC0F2419),
    bottom: Color(0xCC07130E),
  );
  static const standardOff = HATileColors(
    ink: _white,
    accent: Color(0xFFCBD5E1),
    badge: Color(0x29CBD5E1),
    border: Color(0x26E2E8F0),
    top: Color(0xCC151B2A),
    bottom: Color(0xCC080C12),
  );
  static const standardTemperature = HATileColors(
    ink: _white,
    accent: Color(0xFFFBBF24),
    badge: Color(0x29FBBF24),
    border: Color(0x33F59E0B),
    top: Color(0xCC271507),
    bottom: Color(0xCC120903),
  );
  static const standardHumidity = HATileColors(
    ink: _white,
    accent: Color(0xFF7DD3FC),
    badge: Color(0x297DD3FC),
    border: Color(0x3338BDF8),
    top: Color(0xCC081D2D),
    bottom: Color(0xCC04111B),
  );
  static const standardValue = HATileColors(
    ink: _white,
    accent: Color(0xFF67E8F9),
    badge: Color(0x2967E8F9),
    border: Color(0x3322D3EE),
    top: Color(0xCC0B2027),
    bottom: Color(0xCC061217),
  );
}

const _black = Color(0xFF000000);
const _white = Color(0xFFFFFFFF);

Color _mix(Color from, Color to, double share) => Color.lerp(from, to, share)!;

/// The contrast of WCAG 2.2, from 1 to 21.
double contrastBetween(Color a, Color b) {
  final light = [a.computeLuminance(), b.computeLuminance()]..sort();
  return (light.last + 0.05) / (light.first + 0.05);
}

/// [color] with as much white as it needs to stand out from [against].
Color _lighten(Color color, {required Color against, required double atLeast}) {
  const steps = 20;
  for (var step = 0; step < steps; step += 1) {
    final lighter = _mix(color, _white, step / steps);
    if (contrastBetween(lighter, against) >= atLeast) {
      return lighter;
    }
  }
  return _white;
}

/// "#3b82f6". Null for everything else, so that a broken setting leaves the standard colours.
Color? parseTileColor(dynamic value) {
  final match = value is String ? RegExp(r'^\s*#([0-9a-fA-F]{6})\s*$').firstMatch(value) : null;
  return match == null ? null : Color(0xFF000000 | int.parse(match[1]!, radix: 16));
}

/// The size of a text of [letters] in a row, so that it finds room. Roboto needs about 0.6 of its size for a letter.
double fittingSize(int letters, {required double size, required double room, required double atLeast}) =>
    math.max(atLeast, math.min(size, room / (0.6 * math.max(1, letters))));
