import 'dart:math' as math;

/// The moment on the full hour: a mouse blows the candles out, three small fireworks go up, the greeting is written anew, and the
/// candles light up again. Everything follows from the seconds since the hour.
class HourlyShow {
  /// No show takes longer.
  static const length = Duration(seconds: 17);

  /// At midnight the mirror gets dressed first: the cake has to be there and burning before anybody can blow it out.
  static const midnight = 0, _dresses = 10; // seconds

  /// At midnight, when the birthday begins, and as long as guests come.
  static const hours = [midnight, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];

  final double seconds;

  const HourlyShow(this.seconds);

  /// The show that goes on at a time, or null. A try-out that [ends] soon has two of them.
  static HourlyShow? at(DateTime now, {DateTime? ends}) {
    final DateTime start;
    if (ends != null) {
      final left = ends.difference(now);
      start = ends.subtract(Duration(seconds: left > const Duration(seconds: 48) ? 96 : 44));
    } else {
      if (!hours.contains(now.hour)) return null;
      start = DateTime(now.year, now.month, now.day, now.hour, 0, now.hour == midnight ? _dresses : 0);
    }
    final since = now.difference(start);
    return since.isNegative || since > length ? null : HourlyShow(since.inMicroseconds / Duration.microsecondsPerSecond);
  }

  double _part(double from, double to) => ((seconds - from) / (to - from)).clamp(0.0, 1.0);

  static const breath = 2.9;
  static const _out = 3.15, _on = 10.8;

  /// How much a candle burns. The flames go out from the first one to the last, and come back in the same order. [turn] is
  /// the place of the candle among all, from 0 to 1.
  double flame(double turn) {
    final out = _out + 0.55 * turn, on = _on + 2.2 * turn;
    if (seconds < out) return 1;
    if (seconds < on) return math.max(0, 1 - (seconds - out) / 0.18);
    final part = (seconds - on) / 0.7;
    return part >= 1 ? 1 : part + 0.35 * math.sin(part * math.pi);
  }

  /// Seconds since the candle went out. Null while there is no smoke.
  double? smoke(double turn) {
    final since = seconds - _out - 0.55 * turn;
    return since < 0 || since > 2.6 ? null : since;
  }

  /// How strongly the air moves away from the mouse.
  double get wind => _part(breath, breath + 0.25) * (1 - _part(3.8, 4.4));

  /// The greeting steps back for the fireworks and is written again after them.
  double get greetingShown => seconds < 10 ? 1 - _part(3.6, 4.6) : 1;
  double get greetingWritten => seconds < 5 ? 1 : _part(10, 14.6);

  /// When the fireworks go up.
  static const rockets = [4.1, 5.3, 6.5];
}
