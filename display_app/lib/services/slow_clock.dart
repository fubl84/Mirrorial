import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Moves what moves by itself. A Ticker would draw the whole screen 60 times a second, all day, also for a cloud that
/// needs that long for a single pixel.
///
/// It is one timer for everybody, and it only runs while somebody listens. All paces count the same steps, so what moves at
/// 5 and what moves at 15 pictures a second share their pictures.
class SlowClock {
  static const _stepsPerSecond = 30;

  final Map<int, _Pace> _paces = {};
  Timer? _timer;
  int _steps = 0;
  bool _isStill = false;

  /// At night it stands still, whoever listens.
  set isStill(bool value) {
    if (value == _isStill) return;
    _isStill = value;
    _restart();
  }

  /// The seconds of this clock, [pictures] times a second. 30 must be a multiple of [pictures].
  ValueListenable<double> pace(double pictures) {
    final every = _stepsPerSecond / pictures;
    assert(every == every.roundToDouble());
    return _paces.putIfAbsent(every.round(), () => _Pace(this, every.round()));
  }

  bool get isRunning => _timer != null;

  void _restart() {
    _timer?.cancel();
    _timer = null;
    final awake = _paces.values.where((pace) => pace.isAwake).toList();
    if (awake.isEmpty || _isStill) return;
    final stride = awake.map((pace) => pace.every).reduce((a, b) => a.gcd(b));
    final start = _steps - _steps % stride;
    _timer = Timer.periodic(const Duration(seconds: 1) * stride ~/ _stepsPerSecond, (timer) {
      final before = _steps;
      // timer.tick also counts what a busy moment has missed.
      _steps = start + timer.tick * stride;
      for (final pace in awake) {
        if (_steps ~/ pace.every != before ~/ pace.every) pace.notifyListeners();
      }
      // Who stops listening while it is told the time counts as a listener until all have been told.
      if (timer.isActive && !awake.any((pace) => pace.isAwake)) _restart();
    });
  }
}

class _Pace extends ChangeNotifier implements ValueListenable<double> {
  final SlowClock clock;
  final int every;

  _Pace(this.clock, this.every);

  bool get isAwake => hasListeners;

  @override
  double get value => (clock._steps - clock._steps % every) / SlowClock._stepsPerSecond;

  @override
  void addListener(VoidCallback listener) {
    final wasAwake = isAwake;
    super.addListener(listener);
    if (!wasAwake) clock._restart();
  }

  @override
  void removeListener(VoidCallback listener) {
    final wasAwake = isAwake;
    super.removeListener(listener);
    if (wasAwake && !isAwake) clock._restart();
  }

  @override
  void notifyListeners() => super.notifyListeners();
}

final slowClockProvider = Provider((ref) => SlowClock());
