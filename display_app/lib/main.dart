import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'festive/birthday/birthday.dart';
import 'festive/festive.dart';
import 'services/backend_client.dart';
import 'services/config_service.dart';
import 'services/context_service.dart';
import 'services/day_scene.dart';
import 'services/event_bus.dart';
import 'services/slow_clock.dart';
import 'widgets/flex_grid.dart';
import 'widgets/modules/daily_brief_module.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('en');
  await initializeDateFormatting('de');
  runApp(
    const ProviderScope(
      child: MirrorialApp(),
    ),
  );
}

/// The colours, the font and the text size of the settings page. What cannot be read there, for example from a backup file that
/// somebody has edited, gets its usual value: one wrong colour must not take everything off the wall.
ThemeData buildDisplayTheme(Map theme) {
  Color colorOf(String name, Color usual) {
    final text = theme[name];
    return text is String && RegExp(r'^#[0-9a-fA-F]{6}$').hasMatch(text) ? Color(int.parse(text.substring(1), radix: 16) | 0xFF000000) : usual;
  }

  final primaryColor = colorOf('primaryColor', const Color(0xFFFFFFFF));
  final secondaryColor = colorOf('secondaryColor', const Color(0xFF888888));
  final accentColor = colorOf('accentColor', const Color(0xFF00BCD4));
  final fontSizeBase = switch (theme['fontSizeBase']) {
    final num size when size.isFinite => size.clamp(8, 64).toDouble(), // as in backend/src/settings/sections.js
    _ => 16.0,
  };
  final fontFamily = GoogleFonts.asMap().containsKey(theme['fontFamily']) ? theme['fontFamily'] as String : 'Roboto';

  return ThemeData(
    brightness: Brightness.dark,
    scaffoldBackgroundColor: Colors.black,
    // Google Fonts loads one file per weight, so a module can only use the weights that are named here. Those of Roboto are in
    // fonts/ and come with the app. Another font is downloaded once.
    textTheme: GoogleFonts.getTextTheme(
      fontFamily,
      TextTheme(
        displayLarge: TextStyle(color: primaryColor, fontSize: fontSizeBase * 4, fontWeight: FontWeight.bold),
        bodyLarge: TextStyle(color: primaryColor, fontSize: fontSizeBase),
        bodyMedium: TextStyle(color: secondaryColor, fontSize: fontSizeBase * 0.8),
        titleLarge: TextStyle(color: accentColor, fontSize: fontSizeBase * 1.2, fontWeight: FontWeight.bold),
        titleMedium: TextStyle(color: primaryColor, fontSize: fontSizeBase, fontWeight: FontWeight.w500),
      ),
    ),
    iconTheme: IconThemeData(color: accentColor),
  );
}

class MirrorialApp extends ConsumerWidget {
  const MirrorialApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final configAsync = ref.watch(configStreamProvider);

    return configAsync.when(
      data: (config) {
        if (config.isEmpty) {
          return const MaterialApp(
            debugShowCheckedModeBanner: false,
            home: Scaffold(
              backgroundColor: Colors.black,
              body: Center(
                child: Text(
                  'Mirrorial Engine Active\n\nNo modules configured.\nUse the Remote UI to add panes.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Colors.white24, fontSize: 14),
                ),
              ),
            ),
          );
        }

        final rotation = (config['system']?['rotation'] as num?)?.toDouble() ?? 0.0;

        return MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: buildDisplayTheme(config['theme'] ?? {}),
          home: Scaffold(
            body: RotatedBox(
              quarterTurns: (rotation / 90).round() % 4,
              child: Mirror(config: config),
            ),
          ),
        );
      },
      loading: () => const MaterialApp(
        debugShowCheckedModeBanner: false,
        home: Scaffold(
          backgroundColor: Colors.black,
          body: Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                CircularProgressIndicator(color: Colors.white12),
                SizedBox(height: 24),
                Text('MIRRORIAL\nConnecting to Display Engine...', 
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Colors.white12, fontSize: 10, letterSpacing: 2)
                ),
              ],
            ),
          ),
        ),
      ),
      error: (e, st) => MaterialApp(
        debugShowCheckedModeBanner: false,
        home: Scaffold(
          backgroundColor: Colors.black,
          body: Center(child: Text('Fatal Error: $e', style: const TextStyle(color: Colors.redAccent))),
        ),
      ),
    );
  }
}

/// Everything on the glass, from the back to the front.
class Mirror extends ConsumerWidget {
  final Map<String, dynamic> config;

  const Mirror({super.key, required this.config});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final times = dayTimesOf(config), isNight = ref.watch(daySceneProvider) == DayScene.night;
    ref.watch(slowClockProvider).isStill = isNight;
    const nothing = SizedBox.shrink(); // holds the place, or the modules would start anew
    return Stack(
      children: [
        _DisplayStatusReporter(config: config),
        isNight ? nothing : const FestiveBackground(),
        const FlexGrid(),
        isNight ? nothing : const BirthdayLayer(),
        isNight ? nothing : const FestiveForeground(),
        const AlertOverlay(),
        if (times != null)
          Positioned.fill(
            child: IgnorePointer(
              child: AnimatedOpacity(opacity: isNight ? 1 - times.light : 0, duration: briefFade, child: const ColoredBox(color: Colors.black)),
            ),
          ),
      ],
    );
  }
}

class _DisplayStatusReporter extends ConsumerStatefulWidget {
  final Map<String, dynamic> config;

  const _DisplayStatusReporter({required this.config});

  @override
  ConsumerState<_DisplayStatusReporter> createState() => _DisplayStatusReporterState();
}

class _DisplayStatusReporterState extends ConsumerState<_DisplayStatusReporter> {
  static const _longestWait = Duration(minutes: 1);

  String? _lastSignature;
  Timer? _nextTry;

  @override
  void dispose() {
    _nextTry?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (kIsWeb) {
      return const SizedBox.shrink(); // the live picture on the page is not the display
    }
    final shown = widget.config['shown'];
    if (shown is String && shown != ref.read(drawnSettingsProvider)) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          ref.read(drawnSettingsProvider.notifier).state = shown;
        }
      });
    }

    final mediaQuery = MediaQuery.of(context);
    final size = mediaQuery.size;
    final signature = '${size.width.round()}x${size.height.round()}@${mediaQuery.devicePixelRatio.toStringAsFixed(2)}';

    if (_lastSignature != signature) {
      _lastSignature = signature;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _reportStatus(signature, {'width': size.width.round(), 'height': size.height.round(), 'devicePixelRatio': mediaQuery.devicePixelRatio});
      });
    }

    return const SizedBox.shrink();
  }

  // At the start of the mirror the display is often faster than the backend, and an update waits for this message. So it is sent until it
  // has arrived.
  Future<void> _reportStatus(String signature, Map<String, Object> status, {Duration wait = const Duration(seconds: 2)}) async {
    if (!mounted || signature != _lastSignature) return;
    try {
      await ref.read(backendClientProvider).postJson(resolveBackendBaseUrl(widget.config), '/api/display/status', status);
    } catch (_) {
      if (!mounted) return;
      final next = wait * 2;
      _nextTry?.cancel();
      _nextTry = Timer(wait, () => _reportStatus(signature, status, wait: next < _longestWait ? next : _longestWait));
    }
  }
}

class AlertOverlay extends ConsumerWidget {
  const AlertOverlay({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final event = ref.watch(eventBusProvider);
    if (event == null) return const SizedBox.shrink();

    return Positioned(
      top: 40,
      left: 20,
      right: 20,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 500),
        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
        decoration: BoxDecoration(
          color: _getAlertColor(event.type).withValues(alpha: 0.2),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: _getAlertColor(event.type).withValues(alpha: 0.5), width: 2),
        ),
        child: Row(
          children: [
            Icon(_getAlertIcon(event.type), color: _getAlertColor(event.type), size: 28),
            const SizedBox(width: 16),
            Expanded(
              child: Text(
                event.message,
                style: TextStyle(
                  color: _getAlertColor(event.type),
                  fontSize: 20,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Color _getAlertColor(SystemEventType type) {
    switch (type) {
      case SystemEventType.weatherAlert: return Colors.lightBlueAccent;
      case SystemEventType.haAlert: return Colors.orangeAccent;
      case SystemEventType.calendarAlert: return Colors.redAccent;
      default: return Colors.white;
    }
  }

  IconData _getAlertIcon(SystemEventType type) {
    switch (type) {
      case SystemEventType.weatherAlert: return Icons.warning_amber_rounded;
      case SystemEventType.haAlert: return Icons.notification_important_rounded;
      case SystemEventType.calendarAlert: return Icons.event_available_rounded;
      default: return Icons.info_outline_rounded;
    }
  }
}
