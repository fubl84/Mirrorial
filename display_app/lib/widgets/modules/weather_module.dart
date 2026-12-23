import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../layout/layout_helpers.dart';
import '../../services/context_service.dart';
import '../../services/display_preferences.dart';
import '../../services/slow_clock.dart';
import '../../services/weather_service.dart';
import '../stale_badge.dart';

class WeatherModule extends ConsumerWidget {
  final Map config;
  final ModuleLayoutData? layoutData;
  final Map<String, dynamic>? rootConfig;

  const WeatherModule({super.key, required this.config, this.layoutData, this.rootConfig});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final question = weatherQuestionOf(config);
    final locale = resolveDisplayLocale(rootConfig);
    // Without a name of its own it is the town alone, as the page says it: "Bremen" of "Bremen, Deutschland".
    final place = [config['displayName'], '${config['location'] ?? ''}'.split(',').first]
        .whereType<String>()
        .map((name) => name.trim())
        .firstWhere((name) => name.isNotEmpty, orElse: () => '');
    // Nobody can tell small parts for several towns apart without their names. A single one stays without.
    final towns = {
      for (final part in getAllModules(rootConfig ?? const {}))
        if (part['type'] == 'weather') weatherQuestionOf(part['config'] as Map),
    };

    return ref.watch(weatherProvider(question)).when(
      data: (result) {
        final (:weather, :whyNot) = result.value;
        if (weather == null) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              if (question != null && place.isNotEmpty) Text(place, style: Theme.of(context).textTheme.bodyLarge, maxLines: 1, overflow: TextOverflow.ellipsis),
              Text(translateDisplayLabel(whyNot ?? 'weather_none', locale), style: const TextStyle(color: Colors.grey)),
            ],
          );
        }

        return StaleBadge(
          stale: weather.stale ?? result.stale,
          locale: locale,
          use24HourFormat: resolveUse24HourFormat(null, rootConfig),
          hasOwnLine: true,
          child: LayoutBuilder(
          builder: (context, constraints) {
            final variant = _resolveWeatherVariant(constraints, layoutData);
            // Below this height the days would hang out of the module.
            final hasRoomForDays = constraints.maxHeight >= 180;
            final forecastCount = hasRoomForDays ? _forecastCountForVariant(variant, constraints.maxWidth, weather.forecast.length) : 0;
            final align = layoutData?.align ?? 'stretch';

            return AnimatedSwitcher(
              duration: const Duration(milliseconds: 450),
              child: switch (variant) {
                _WeatherVariant.compact => _CompactWeather(
                    key: const ValueKey('weather-compact'),
                    weather: weather,
                    place: towns.length > 1 && constraints.maxHeight >= 80 ? place : '',
                    locale: locale,
                    align: align,
                  ),
                _WeatherVariant.card => _WeatherCardLayout(
                    key: const ValueKey('weather-card'),
                    weather: weather,
                    place: place,
                    locale: locale,
                    forecastCount: forecastCount,
                    wideMode: false,
                    align: align,
                  ),
                _WeatherVariant.panorama => _WeatherCardLayout(
                    key: const ValueKey('weather-panorama'),
                    weather: weather,
                    place: place,
                    locale: locale,
                    forecastCount: forecastCount,
                    wideMode: true,
                    align: align,
                  ),
                _WeatherVariant.hero => _WeatherHeroLayout(
                    key: const ValueKey('weather-hero'),
                    weather: weather,
                    place: place,
                    locale: locale,
                    forecastCount: forecastCount,
                    align: align,
                  ),
              },
            );
          },
        ));
      },
      loading: () => const Center(child: SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2))),
      error: (e, st) => const Icon(Icons.error_outline, color: Colors.red),
    );
  }
}

enum _WeatherVariant { compact, card, panorama, hero }

_WeatherVariant _resolveWeatherVariant(BoxConstraints constraints, ModuleLayoutData? layoutData) {
  final width = constraints.maxWidth.isFinite ? constraints.maxWidth : (layoutData?.bounds.width ?? 0);
  final height = constraints.maxHeight.isFinite ? constraints.maxHeight : (layoutData?.bounds.height ?? 0);
  final aspect = width / math.max(height, 1);
  final density = layoutData?.density ?? ModuleVisualDensity.medium;

  if (density == ModuleVisualDensity.compact || height < 140 || width < 260) {
    return _WeatherVariant.compact;
  }
  if (density == ModuleVisualDensity.expanded && width >= 900 && height >= 420) {
    return _WeatherVariant.hero;
  }
  if (aspect >= 2.4 && width >= 1180 && height >= 220) {
    return _WeatherVariant.panorama;
  }
  return _WeatherVariant.card;
}

int _forecastCountForVariant(_WeatherVariant variant, double width, int availableItems) {
  if (availableItems <= 0) {
    return 0;
  }

  switch (variant) {
    case _WeatherVariant.compact:
      return 0;
    case _WeatherVariant.card:
      return math.min(width >= 760 ? 3 : 2, availableItems);
    case _WeatherVariant.panorama:
      return math.min(math.max(4, ((width + 10) / 170).floor()), availableItems);
    case _WeatherVariant.hero:
      return math.min(math.max(4, ((width + 10) / 180).floor()), availableItems);
  }
}

class _CompactWeather extends StatelessWidget {
  final WeatherData weather;
  final String place;
  final String locale;
  final String align;

  const _CompactWeather({super.key, required this.weather, required this.place, required this.locale, required this.align});

  @override
  Widget build(BuildContext context) {
    return _AlignedWeatherBlock(
      align: align,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          _AnimatedWeatherHeroIcon(kind: weather.visualKind, size: 46),
          const SizedBox(width: 12),
          Flexible(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                if (place.isNotEmpty)
                  Text(
                    place,
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: Theme.of(context).textTheme.bodyLarge?.color, fontWeight: FontWeight.w600),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                Text(
                  '${weather.temp.round()}°',
                  style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                        color: Theme.of(context).textTheme.displayLarge?.color,
                        fontWeight: FontWeight.w700,
                      ),
                ),
                Text(
                  translateDisplayLabel('weather_${weather.visualKind}', locale),
                  style: Theme.of(context).textTheme.bodyMedium,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _WeatherCardLayout extends StatelessWidget {
  final WeatherData weather;
  final String place;
  final String locale;
  final int forecastCount;
  final bool wideMode;
  final String align;

  const _WeatherCardLayout({
    super.key,
    required this.weather,
    required this.place,
    required this.locale,
    required this.forecastCount,
    required this.wideMode,
    required this.align,
  });

  @override
  Widget build(BuildContext context) {
    final forecast = weather.forecast.take(forecastCount).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _HeroAndChangeBlock(
          weather: weather,
          place: place,
          locale: locale,
          iconSize: wideMode ? 86 : 74,
          tempFontSize: wideMode ? 58 : 50,
          align: align,
        ),
        if (forecast.isNotEmpty) ...[
          const SizedBox(height: 16),
          Expanded(
            child: _ForecastRow(
              items: forecast,
              locale: locale,
              largeCards: wideMode,
            ),
          ),
        ],
      ],
    );
  }
}

class _WeatherHeroLayout extends StatelessWidget {
  final WeatherData weather;
  final String place;
  final String locale;
  final int forecastCount;
  final String align;

  const _WeatherHeroLayout({
    super.key,
    required this.weather,
    required this.place,
    required this.locale,
    required this.forecastCount,
    required this.align,
  });

  @override
  Widget build(BuildContext context) {
    final forecast = weather.forecast.take(forecastCount).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _HeroAndChangeBlock(
          weather: weather,
          place: place,
          locale: locale,
          iconSize: 96,
          tempFontSize: 64,
          align: align,
        ),
        if (forecast.isNotEmpty) ...[
          const SizedBox(height: 18),
          Text(translateDisplayLabel('forecast', locale), style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 12),
          Expanded(
            child: _ForecastRow(
              items: forecast,
              locale: locale,
              largeCards: true,
            ),
          ),
        ],
      ],
    );
  }
}

class _HeroAndChangeBlock extends ConsumerWidget {
  final WeatherData weather;
  final String place;
  final String locale;
  final double iconSize;
  final double tempFontSize;
  final String align;

  const _HeroAndChangeBlock({
    required this.weather,
    required this.place,
    required this.locale,
    required this.iconSize,
    required this.tempFontSize,
    required this.align,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final weatherHero = _CurrentWeatherHero(
      weather: weather,
      place: place,
      locale: locale,
      iconSize: iconSize,
      tempFontSize: tempFontSize,
    );
    final change = weather.changeAfter(ref.read(briefClockProvider)());
    final upcoming = change == null ? null : _UpcomingChangeChip(change: change, locale: locale);

    final heroGroup = LayoutBuilder(
      builder: (context, constraints) {
        final wide = constraints.maxWidth >= 760;
        if (upcoming == null) {
          return weatherHero;
        }
        if (wide) {
          return Row(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Flexible(child: weatherHero),
              const SizedBox(width: 16),
              upcoming,
            ],
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            weatherHero,
            const SizedBox(height: 12),
            upcoming,
          ],
        );
      },
    );

    return _AlignedWeatherBlock(
      align: align,
      child: heroGroup,
    );
  }
}

class _CurrentWeatherHero extends StatelessWidget {
  final WeatherData weather;
  final String place;
  final String locale;
  final double iconSize;
  final double tempFontSize;

  const _CurrentWeatherHero({
    required this.weather,
    required this.place,
    required this.locale,
    required this.iconSize,
    required this.tempFontSize,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        _AnimatedWeatherHeroIcon(kind: weather.visualKind, size: iconSize),
        const SizedBox(width: 14),
        Flexible( // a long name gives way to the temperature
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                place,
                style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                      fontSize: 18,
                      fontWeight: FontWeight.w600,
                    ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 3),
              Text(
                translateDisplayLabel('weather_${weather.visualKind}', locale),
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(fontSize: 15),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ),
        const SizedBox(width: 12),
        Column(
          crossAxisAlignment: CrossAxisAlignment.end,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              '${weather.temp.round()}°',
              style: Theme.of(context).textTheme.displayLarge?.copyWith(
                    fontSize: tempFontSize,
                    fontWeight: FontWeight.w700,
                    height: 0.92,
                  ),
            ),
            if (weather.feelsLike != null)
              Text(
                '${translateDisplayLabel('feels_like', locale)} ${weather.feelsLike!.round()}°',
                style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                      fontSize: 16,
                      color: Theme.of(context).textTheme.bodyMedium?.color,
                    ),
              ),
          ],
        ),
      ],
    );
  }
}

class _AlignedWeatherBlock extends StatelessWidget {
  final String align;
  final Widget child;

  const _AlignedWeatherBlock({required this.align, required this.child});

  @override
  Widget build(BuildContext context) {
    final alignment = switch (align) {
      'center' => Alignment.center,
      'end' => Alignment.centerRight,
      _ => Alignment.centerLeft,
    };

    return Align(
      alignment: alignment,
      child: child,
    );
  }
}

class _UpcomingChangeChip extends StatelessWidget {
  final WeatherUpcomingChange change;
  final String locale;

  const _UpcomingChangeChip({required this.change, required this.locale});

  @override
  Widget build(BuildContext context) {
    final label = _buildUpcomingChangeLabel(change, locale);

    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 260),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: 0.05),
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: Theme.of(context).iconTheme.color?.withValues(alpha: 0.22) ?? Colors.white12),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Icon(Icons.schedule_rounded, size: 15, color: Theme.of(context).iconTheme.color),
            ),
            const SizedBox(width: 8),
            Flexible(
              child: Text(
                label,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(fontSize: 13, height: 1.2),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ForecastRow extends StatelessWidget {
  final List<WeatherForecastItem> items;
  final String locale;
  final bool largeCards;

  const _ForecastRow({
    required this.items,
    required this.locale,
    required this.largeCards,
  });

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final spacing = items.length >= 6 ? 8.0 : 10.0;
        final cardWidth = (constraints.maxWidth - ((items.length - 1) * spacing)) / items.length;
        final cardHeight = constraints.maxHeight;
        final iconSize = math.min(cardHeight * 0.42, cardWidth * 0.7).clamp(38.0, largeCards ? 82.0 : 68.0);
        final dayFontSize = math.min(cardHeight * 0.14, cardWidth * 0.22).clamp(15.0, largeCards ? 24.0 : 19.0);
        final highFontSize = math.min(cardHeight * 0.2, cardWidth * 0.28).clamp(22.0, largeCards ? 34.0 : 28.0);
        final lowFontSize = math.min(cardHeight * 0.12, cardWidth * 0.16).clamp(13.0, largeCards ? 19.0 : 16.0);
        final verticalPadding = ((cardHeight - iconSize - dayFontSize - highFontSize - 5) / 2).clamp(2.0, largeCards ? 14.0 : 12.0);

        return Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: items.asMap().entries.map((entry) {
            final index = entry.key;
            final item = entry.value;

            return Expanded(
              child: Container(
                margin: EdgeInsets.only(right: index == items.length - 1 ? 0 : spacing),
                padding: EdgeInsets.symmetric(vertical: verticalPadding, horizontal: largeCards ? 12 : 10),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.045),
                  borderRadius: BorderRadius.circular(18),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Text(
                      DateFormat('E', locale).format(item.date),
                      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                            fontSize: dayFontSize,
                            fontWeight: FontWeight.w600,
                            height: 1.0,
                          ),
                    ),
                    const Spacer(),
                    _StaticWeatherGlyph(kind: item.visualKind, size: iconSize),
                    const Spacer(),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          '${item.maxTemp.round()}°',
                          style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                                fontWeight: FontWeight.w700,
                                fontSize: highFontSize,
                                height: 1.0,
                              ),
                        ),
                        SizedBox(width: math.max(4, cardWidth * 0.03)),
                        Padding(
                          padding: EdgeInsets.only(bottom: largeCards ? 4 : 3),
                          child: Text(
                            '${item.minTemp.round()}°',
                            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                                  fontSize: lowFontSize,
                                  fontWeight: FontWeight.w600,
                                  color: Colors.white.withValues(alpha: 0.72),
                                  height: 1.0,
                                ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            );
          }).toList(),
        );
      },
    );
  }
}

class _AnimatedWeatherHeroIcon extends ConsumerWidget {
  static const _loopSeconds = 4;

  final String kind;
  final double size;

  const _AnimatedWeatherHeroIcon({required this.kind, required this.size});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // From one picture to the next nothing on the icon moves more than about one pixel. The short flash of a storm is seen at
    // 7.5 pictures a second and missed at 5.
    final clock = ref.watch(slowClockProvider).pace(switch (kind) { 'clear' || 'partly_cloudy' || 'cloudy' => 5, _ => 7.5 });
    return RepaintBoundary(
      child: ValueListenableBuilder(
        valueListenable: clock,
        builder: (context, seconds, _) => _WeatherGlyph(
          kind: kind,
          size: size,
          progress: (seconds / _loopSeconds) % 1,
        ),
      ),
    );
  }
}

class _StaticWeatherGlyph extends StatelessWidget {
  final String kind;
  final double size;

  const _StaticWeatherGlyph({required this.kind, required this.size});

  @override
  Widget build(BuildContext context) {
    return _WeatherGlyph(kind: kind, size: size, progress: 0.35);
  }
}

class _WeatherGlyph extends StatelessWidget {
  final String kind;
  final double size;
  final double progress;

  const _WeatherGlyph({
    required this.kind,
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
          child: _outlinedIcon(Icons.wb_sunny_rounded, size * 0.54, const Color(0xFFFBBF24)),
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
    final cloud = _outlinedIcon(Icons.cloud_rounded, size * 0.76, Colors.white.withValues(alpha: 0.84));

    return [
      Positioned(
        top: size * 0.12,
        child: cloud,
      ),
      ...List.generate(4, (index) {
        final localProgress = (progress + (index * 0.17)) % 1.0;
        final offset = (localProgress * size * 0.28) % (size * 0.28);
        final leftBase = size * (0.2 + (index * 0.14));
        return Positioned(
          left: leftBase + (index.isEven ? -2 : 2),
          top: size * 0.54 + offset,
          child: Transform.rotate(
            angle: index.isEven ? 0.08 : -0.08,
            child: Container(
              width: size * 0.045,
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

String _buildUpcomingChangeLabel(WeatherUpcomingChange change, String locale) {
  final hours = change.hoursUntil;
  final timeLabel = locale == 'de' ? 'in ~$hours Std.' : 'in ~$hours h';

  if (locale == 'de') {
    return switch (change.code) {
      'rain_start' => 'Regen $timeLabel',
      'snow_start' => 'Schnee $timeLabel',
      'storm_start' => 'Gewitterrisiko $timeLabel',
      'fog_start' => 'Nebel $timeLabel',
      'fog_lifts' => 'Nebel lichtet sich $timeLabel',
      'some_clouds' => 'Erste Wolken $timeLabel',
      'clouds_increase' => 'Mehr Wolken $timeLabel',
      'clouds_thicken' => 'Wolken werden dichter $timeLabel',
      'clouds_break' => 'Wolken lockern auf $timeLabel',
      'precipitation_eases' => 'Niederschlag lässt nach $timeLabel',
      'clearing' => 'Es klart auf $timeLabel',
      _ => 'Wetterumschwung $timeLabel',
    };
  }

  return switch (change.code) {
    'rain_start' => 'Rain $timeLabel',
    'snow_start' => 'Snow $timeLabel',
    'storm_start' => 'Storm risk $timeLabel',
    'fog_start' => 'Fog $timeLabel',
    'fog_lifts' => 'Fog lifting $timeLabel',
    'some_clouds' => 'Some clouds $timeLabel',
    'clouds_increase' => 'More clouds $timeLabel',
    'clouds_thicken' => 'Clouds thicken $timeLabel',
    'clouds_break' => 'Clouds break up $timeLabel',
    'precipitation_eases' => 'Rain easing $timeLabel',
    'clearing' => 'Clearing skies $timeLabel',
    _ => 'Conditions shift $timeLabel',
  };
}
