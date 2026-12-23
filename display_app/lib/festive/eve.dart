import 'tree_glow.dart';

/// Christmas Eve on the mirror: all day the tree stands there dark. Then its lamps light up, the star, and a greeting is
/// written. It stays until the evening is over.
typedef Eve = ({TreeGlow tree, double written, double shown});

/// The hour of the day at which the tree lights up.
const eveHour = 18;

/// When the tree lights up, and when the greeting goes. A try-out has a short one.
typedef Evening = ({DateTime lightsUp, DateTime ends});

/// What is to be seen on the evening at this time, or on the day before it.
Eve eveAt(DateTime now, Evening evening) {
  double seconds(DateTime from, DateTime to) => to.difference(from).inMicroseconds / Duration.microsecondsPerSecond;
  final sinceLight = seconds(evening.lightsUp, now), toEnd = seconds(now, evening.ends);
  double part(double from, double to) => ((sinceLight - from) / (to - from)).clamp(0.0, 1.0);
  return (
    tree: TreeGlow(lamps: part(0, 6.5), star: part(7, 8.4)),
    written: part(9.2, 14),
    shown: ((toEnd - 1) / 7).clamp(0.0, 1.0),
  );
}
