/// One that leaves. [at] is [planned] as long as nobody has said anything about a delay.
typedef Departure = ({String line, String to, DateTime at, DateTime planned, bool isLive, bool isCancelled, String platform});

/// What leaves at a stop, as POST /api/display/departures answers it.
class DepartureBoard {
  /// When Transitous gave the answer.
  final DateTime at;
  final bool isOld;

  /// Before that nothing can be new.
  final Duration nextIn;
  final List<Departure> departures; // the next one first

  const DepartureBoard({required this.at, required this.isOld, required this.nextIn, required this.departures});

  factory DepartureBoard.fromJson(Map<String, dynamic> json) => DepartureBoard(
        at: DateTime.parse(json['at'] as String),
        isOld: json['isOld'] == true,
        nextIn: Duration(seconds: (json['nextIn'] as num).toInt()),
        departures: [
          for (final departure in json['departures'] as List)
            (
              line: departure['line'] as String,
              to: departure['to'] as String,
              at: DateTime.parse(departure['at'] as String),
              planned: DateTime.parse(departure['planned'] as String),
              isLive: departure['isLive'] == true,
              isCancelled: departure['isCancelled'] == true,
              platform: departure['platform'] as String,
            ),
        ],
      );
}

/// A departure as it is told at a moment. Two that say the same are equal, so nobody draws them again.
///   minutes  until it leaves, null when its time of day is told
///   delay    in minutes
typedef DepartureRow = ({String line, String to, DateTime at, DateTime planned, int? minutes, int delay, bool isLive, bool isCancelled, String platform});

const _minute = 60 * 1000;
const _hour = Duration(hours: 1);

/// Seconds do not count: a bus of 7:06 is there for the whole of that minute, and at 7:05 it is one minute.
int _minutesBetween(DateTime from, DateTime to) => to.millisecondsSinceEpoch ~/ _minute - from.millisecondsSinceEpoch ~/ _minute;

/// In the night in which the clocks are set back there are two of 2:30. The second one is not told by its name.
bool _comesAgain(DateTime at) => at.toLocal().hour == at.subtract(_hour).toLocal().hour;

/// What has not left yet, by the clock of the mirror.
List<DepartureRow> rowsAt(List<Departure> departures, DateTime now) => [
      for (final (:line, :to, :at, :planned, :isLive, :isCancelled, :platform) in departures)
        if (_minutesBetween(now, at) case final minutes when minutes >= 0)
          (
            line: line,
            to: to,
            at: at,
            planned: planned,
            minutes: minutes < 60 || _comesAgain(at) ? minutes : null,
            delay: _minutesBetween(planned, at),
            isLive: isLive,
            isCancelled: isCancelled,
            platform: platform,
          ),
    ];
