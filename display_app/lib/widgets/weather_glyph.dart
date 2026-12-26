import 'dart:math' as math;

import 'package:flutter/material.dart';

/// The weather as a symbol that stands still.
class StaticWeatherGlyph extends StatelessWidget {
  final String kind;
  final bool isNight;
  final double size;

  const StaticWeatherGlyph({super.key, required this.kind, this.isNight = false, required this.size});

  /// Drawn large and made smaller: its outlines have a fixed width, and in a small one they hide the drops and the flakes.
  @override
  Widget build(BuildContext context) => SizedBox.square(
        dimension: size,
        child: FittedBox(child: WeatherGlyph(kind: kind, isNight: isNight, size: 74, progress: 0.4)),
      );
}

/// The same at one moment of its movement, from 0 to 1.
class WeatherGlyph extends StatelessWidget {
  final String kind;
  final bool isNight;
  final double size;
  final double progress;

  static const _moon = Color(0xFFFDE68A);

  const WeatherGlyph({
    super.key,
    required this.kind,
    this.isNight = false,
    required this.size,
    required this.progress,
  });

  @override
  Widget build(BuildContext context) {
    final accent = Theme.of(context).iconTheme.color ?? const Color(0xFF8B5CF6);

    return SizedBox(
      width: size,
      height: size,
      child: Stack(
        alignment: Alignment.center,
        clipBehavior: Clip.none,
        children: switch (kind) {
          'clear' when isNight => [_outlinedIcon(Icons.nightlight_round, size * 0.68, _moon)],
          'clear' => _buildClear(accent),
          'partly_cloudy' => _buildPartlyCloudy(accent),
          'cloudy' => _buildCloudy(accent),
          'rain' || 'rain_showers' => _buildRain(accent),
          'snow' || 'snow_showers' => _buildSnow(accent),
          'storm' => _buildStorm(accent),
          'fog' => _buildFog(accent),
          _ => _buildClear(accent),
        },
      ),
    );
  }

  Widget _outlinedIcon(IconData icon, double iconSize, Color fill, {Color outline = Colors.white, double outlineBlur = 10}) {
    return Stack(
      alignment: Alignment.center,
      children: [
        Icon(icon, size: iconSize + 6, color: outline.withValues(alpha: 0.9)),
        Icon(icon, size: iconSize + 2, color: Colors.black.withValues(alpha: 0.25)),
        Icon(icon, size: iconSize, color: fill, shadows: [
          Shadow(
            color: outline.withValues(alpha: 0.35),
            blurRadius: outlineBlur,
          ),
        ]),
      ],
    );
  }

  List<Widget> _buildClear(Color accent) {
    final rayScale = 0.96 + (0.04 * math.sin(progress * math.pi * 2));
    final glowOpacity = 0.14 + (0.04 * math.sin(progress * math.pi * 2));

    return [
      Transform.scale(
        scale: rayScale,
        child: Container(
          width: size * 0.68,
          height: size * 0.68,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            boxShadow: [
              BoxShadow(
                color: const Color(0xFFFBBF24).withValues(alpha: glowOpacity),
                blurRadius: size * 0.14,
                spreadRadius: size * 0.02,
              ),
            ],
            gradient: const RadialGradient(
              colors: [
                Color(0xFFFDE68A),
                Color(0xFFFBBF24),
              ],
            ),
          ),
        ),
      ),
      ...List.generate(6, (index) {
        final angle = ((math.pi * 2) / 6) * index + (progress * 0.6);
        return Positioned(
          left: (size * 0.5) + math.cos(angle) * (size * 0.29) - (size * 0.024),
          top: (size * 0.5) + math.sin(angle) * (size * 0.29) - (size * 0.024),
          child: Container(
            width: size * 0.048,
            height: size * 0.11,
            decoration: BoxDecoration(
              color: const Color(0xFFFCD34D).withValues(alpha: 0.85),
              borderRadius: BorderRadius.circular(999),
            ),
          ),
        );
      }),
    ];
  }

  List<Widget> _buildPartlyCloudy(Color accent) {
    return [
      Positioned(
        left: size * 0.02,
        top: size * 0.02,
        child: Transform.scale(
          scale: 0.95 + (0.08 * math.sin(progress * math.pi * 2)),
          child: isNight ? _outlinedIcon(Icons.nightlight_round, size * 0.5, _moon) : _outlinedIcon(Icons.wb_sunny_rounded, size * 0.54, const Color(0xFFFBBF24)),
        ),
      ),
      Positioned(
        left: size * 0.14 + (math.sin(progress * math.pi * 2) * 2),
        top: size * 0.24,
        child: _outlinedIcon(Icons.cloud_rounded, size * 0.74, Colors.white.withValues(alpha: 0.88)),
      ),
    ];
  }

  List<Widget> _buildCloudy(Color accent) {
    return [
      Positioned(
        left: size * 0.04 + (math.sin(progress * math.pi * 2) * 2.5),
        top: size * 0.18,
        child: _outlinedIcon(Icons.cloud_rounded, size * 0.76, Colors.white.withValues(alpha: 0.82)),
      ),
      Positioned(
        left: size * 0.18 - (math.sin(progress * math.pi * 2) * 2),
        top: size * 0.28,
        child: _outlinedIcon(Icons.cloud_rounded, size * 0.58, Colors.white.withValues(alpha: 0.58)),
      ),
    ];
  }

  List<Widget> _buildRain(Color accent) {
    // The drops fall out of the cloud: in front of it nobody sees them from the other side of the room.
    return [
      ...List.generate(4, (index) {
        final localProgress = (progress + (index * 0.17)) % 1.0;
        final leftBase = size * (0.2 + (index * 0.14));
        return Positioned(
          left: leftBase + (index.isEven ? -2 : 2),
          top: size * (0.6 + (localProgress * 0.28)),
          child: Transform.rotate(
            angle: index.isEven ? 0.08 : -0.08,
            child: Container(
              width: size * 0.06,
              height: size * (0.12 + ((index % 2) * 0.03)),
              decoration: BoxDecoration(
                color: accent.withValues(alpha: 0.95),
                border: Border.all(color: Colors.white.withValues(alpha: 0.55), width: 1),
                borderRadius: BorderRadius.circular(99),
              ),
            ),
          ),
        );
      }),
      Positioned(
        top: size * 0.04,
        child: _outlinedIcon(Icons.cloud_rounded, size * 0.76, Colors.white.withValues(alpha: 0.84)),
      ),
    ];
  }

  List<Widget> _buildSnow(Color accent) {
    // The flakes fall out of the cloud: in front of it they are white on white.
    return [
      ...List.generate(3, (index) {
        final fallen = (progress + (index * 0.4)) % 1.0;
        final drift = math.sin((fallen * math.pi * 2) + index) * size * 0.03;
        return Positioned(
          left: size * (0.2 + (index * 0.22)) + drift,
          top: size * (0.68 + (fallen * 0.2)),
          child: Opacity(
            opacity: math.min(1, (1 - fallen) * 5), // the last bit of the way it melts
            child: Icon(Icons.ac_unit_rounded, size: size * 0.18, color: Colors.white),
          ),
        );
      }),
      Positioned(
        top: size * 0.06,
        child: _outlinedIcon(Icons.cloud_rounded, size * 0.76, Colors.white.withValues(alpha: 0.84)),
      ),
    ];
  }

  List<Widget> _buildStorm(Color accent) {
    final flash = progress > 0.82 ? 1.0 : (progress > 0.46 && progress < 0.5 ? 0.65 : 0.0);

    return [
      Positioned(
        top: size * 0.1,
        child: _outlinedIcon(Icons.cloud_rounded, size * 0.76, Colors.white.withValues(alpha: 0.84)),
      ),
      Positioned(
        top: size * 0.42,
        child: Opacity(
          opacity: 0.75 + (flash * 0.25),
          child: _outlinedIcon(Icons.bolt_rounded, size * 0.34, const Color(0xFFFDE047), outline: Colors.white, outlineBlur: 18),
        ),
      ),
    ];
  }

  List<Widget> _buildFog(Color accent) {
    final drift = math.sin(progress * math.pi * 2) * 5;
    return [
      Positioned(
        top: size * 0.1,
        child: Icon(Icons.cloud_rounded, size: size * 0.64, color: Colors.white.withValues(alpha: 0.68)),
      ),
      ...[0.54, 0.7].map((factor) {
        return Positioned(
          left: size * 0.1 + drift,
          top: size * factor,
          child: Container(
            width: size * 0.72,
            height: size * 0.06,
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.4),
              borderRadius: BorderRadius.circular(99),
            ),
          ),
        );
      }),
    ];
  }
}
