// Rows as Transitous gives them for a stop, invented. test/liveSamples has recorded ones.
//
//   row({ at: '2026-03-18T07:05+01:00', line: '6', to: 'Universität', turn: 0, ... })
//     late    minutes, and with it (0 as well) the row has live data
//     number  of this one train or bus

const isoOf = (time) => new Date(time).toISOString().replace('.000Z', 'Z');

const row = ({
  at, line, to, turn = 0, late, number = '', stop = 'Bremen Am Stern', mode = 'TRAM', isCancelled = false, platform, feed = 'de-VBN', route = line, more = {},
}) => {
  const planned = Date.parse(at);
  const track = platform ? { track: platform, scheduledTrack: platform } : {};
  return {
    place: {
      name: stop, stopId: `${feed}_1`, lat: 53.0897, lon: 8.8372, tz: 'Europe/Berlin', scheduledDeparture: isoOf(planned), departure: isoOf(planned + (late ?? 0) * 60000), cancelled: isCancelled, ...track,
    },
    mode,
    realTime: late !== undefined,
    headsign: to,
    tripTo: { name: to },
    tripId: `20260318_07:00_${feed}_${line}${number}${at}${turn}`,
    routeId: `${feed}_${route}`,
    directionId: `${turn}`,
    routeShortName: line,
    tripShortName: number,
    displayName: line,
    cancelled: isCancelled,
    tripCancelled: isCancelled,
    pickupDropoffType: isCancelled ? 'NOT_ALLOWED' : 'NORMAL',
    ...more,
  };
};

module.exports = { row };
