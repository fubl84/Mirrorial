import 'tree_glow.dart';

/// Christmas Eve on the mirror: all day the tree stands there dark. Then its lamps light up, the star, and a greeting is
/// written. It stays until the day is over.
typedef Eve = ({TreeGlow tree, double written, double shown});

/// The hour of the day at which the tree lights up.
const eveHour = 18;

/// What is to be seen at a time after the tree lights up, or before it.
Eve eveAt(Duration sinceLight) {
  final seconds = sinceLight.inMicroseconds / Duration.microsecondsPerSecond;
  double part(double from, double to) => ((seconds - from) / (to - from)).clamp(0.0, 1.0);
  const midnight = (24 - eveHour) * 3600.0;
  return (
    tree: TreeGlow(lamps: part(0, 6.5), star: part(7, 8.4)),
    written: part(9.2, 14),
    shown: 1 - part(midnight - 8, midnight - 1),
  );
}
