const test = require('node:test');
const assert = require('node:assert/strict');

const { askSource, fakeHttp, sample } = require('./helpers/live');

const HAMBURG = { lat: 53.5524, lon: 10.0075 };
const BERLIN = { lat: 52.5251, lon: 13.3694 };
const GATE = { lat: 52.5163, lon: 13.3777 };
const at = (time) => Date.parse(`2026-12-22T${time}:00Z`);

const train = (number, time, params = {}) => ({
  key: `train:${number}`, entryId: 'x', kind: 'train', eventAt: at(time), params: { number, from: HAMBURG, ...params },
});
const askTrain = (lookup, board = sample('transitousBoard'), now = lookup.eventAt) => {
  const http = fakeHttp((url) => (url.endsWith('/trip') ? sample('transitousTrip') : board));
  return { http, answer: askSource('transitous', lookup, { http, now }) };
};
const changed = (name, change) => ({
  stopTimes: sample('transitousBoard').stopTimes.map((row) => (row.displayName === name ? change(row) : row)),
});

const way = (params, answer) => {
  const http = fakeHttp(answer);
  const lookup = {
    key: 'route:x', entryId: 'x', kind: 'route', eventAt: at('20:48'), params: { from: BERLIN, to: GATE, arriveBy: at('20:48'), ...params },
  };
  return { http, answer: askSource('transitous', lookup, { http }) };
};

test('a live train gives delay and platform, and says that it may miss a delay', async () => {
  assert.deepEqual(await askTrain(train('ICE 1030', '19:26')).answer, {
    status: 'live', approximate: true, value: { platform: '12', delayMinutes: 7 },
  });
});

test('a train without live data is never live, its platform is the one of the timetable', async () => {
  assert.deepEqual(await askTrain(train('ICE 174', '19:29')).answer, { status: 'scheduled', approximate: true, value: { platform: '5' } });
});

test('a train that is 33 minutes late is found by its timetable', async () => {
  const { answer, http } = askTrain(train('NJ 40491', '19:28'));
  assert.equal((await answer).value.delayMinutes, 33);
  assert.equal(http.requests[0].params.realtimeMode, 'REALTIME_ANNOTATION_ONLY', 'otherwise the source sorts and cuts by the real time');
});

test('the calendar may be half an hour off, not more', async () => {
  assert.equal((await askTrain(train('ICE 1030', '19:56')).answer).value.delayMinutes, 7);
  await assert.rejects(askTrain(train('ICE 1030', '19:57')).answer, { kind: 'not_found' });
});

test('another number is another train', async () => {
  await assert.rejects(askTrain(train('ICE 103', '19:26')).answer, { kind: 'not_found' });
  await assert.rejects(askTrain(train('IC 1030', '19:26')).answer, { kind: 'not_found' });
});

test('a regional train is found by its line and by its own number', async () => {
  assert.equal((await askTrain(train('RB 81', '19:41')).answer).value.delayMinutes, 3);
  assert.equal((await askTrain(train('RB 11334', '19:41')).answer).value.delayMinutes, 3);
  assert.equal((await askTrain(train('RE 7', '19:39')).answer).value.delayMinutes, 1, 'two halves of one train');
});

test('a line that runs twice in the window counts only at the exact minute', async () => {
  const board = sample('transitousBoard');
  const [first] = board.stopTimes.filter((row) => row.displayName.startsWith('RE8'));
  board.stopTimes.push({ ...first, place: { ...first.place, scheduledDeparture: '2026-12-22T19:36:00Z', departure: '2026-12-22T19:51:00Z' } });
  assert.equal((await askTrain(train('RE 8', '19:36'), board).answer).value.delayMinutes, 15);
  await assert.rejects(askTrain(train('RE 8', '19:20'), board).answer, { kind: 'not_found' });
});

test('the same train from two feeds: the live one counts, and two live ones have to agree', async () => {
  const twin = (change) => {
    const board = sample('transitousBoard');
    const row = board.stopTimes.find(({ displayName }) => displayName === 'ICE 1030');
    board.stopTimes.unshift({ ...row, ...change, place: { ...row.place, departure: '2026-12-22T19:26:00Z', track: '7' } });
    return askTrain(train('ICE 1030', '19:26'), board).answer;
  };
  assert.deepEqual((await twin({ realTime: false })).value, { platform: '12', delayMinutes: 7 });
  assert.deepEqual(await twin({ realTime: true }), { status: 'unknown', approximate: true, value: {} });
});

test('two trains of one line, two minutes apart, are two trains', async () => {
  const board = sample('transitousBoard');
  const [first] = board.stopTimes.filter((row) => row.displayName.startsWith('RE8'));
  board.stopTimes.push({
    ...first, realTime: false, displayName: 'RE8 (11435)', tripShortName: '011435', place: { ...first.place, scheduledDeparture: '2026-12-22T19:08:00Z', departure: '2026-12-22T19:08:00Z' },
  });
  assert.equal((await askTrain(train('RE 8', '19:08'), board).answer).status, 'scheduled');
  assert.equal((await askTrain(train('RE 8', '19:06'), board).answer).value.delayMinutes, 1);
});

test('two trains of one line in the same minute: nobody knows which one is late', async () => {
  const board = changed('RE7 (11182)', (row) => ({ ...row, realTime: false }));
  assert.deepEqual(await askTrain(train('RE 7', '19:39'), board).answer, { status: 'unknown', approximate: true, value: {} });
});

test('two feeds that name different platforms: none is shown', async () => {
  const board = sample('transitousBoard');
  const row = board.stopTimes.find(({ displayName }) => displayName === 'ICE 1030');
  board.stopTimes.push({ ...row, tripShortName: '1030', place: { ...row.place, track: '7' } });
  assert.deepEqual((await askTrain(train('ICE 1030', '19:26'), board).answer).value, { delayMinutes: 7 });
});

test('a cancelled train has no delay', async () => {
  const board = changed('ICE 1030', (row) => ({ ...row, tripCancelled: true }));
  assert.deepEqual((await askTrain(train('ICE 1030', '19:26'), board).answer).value, { platform: '12', cancelled: true });
});

// The recorded trip goes on from Hamburg over Schwerin (20:37) to Rostock (21:34).
const underWay = (params, trip = sample('transitousTrip')) => {
  const http = fakeHttp((url) => (url.endsWith('/trip') ? trip : sample('transitousBoard')));
  return { http, answer: askSource('transitous', train('ICE 1030', '19:26', params), { http, now: at('20:30') }) };
};
const arrivalIn = async (params, trip) => (await underWay(params, trip).answer).value.arriveDelayMinutes;

test('on the way the arrival counts, and only then it is asked for', async () => {
  const lookup = train('ICE 1030', '19:26', { to: 'Rostock', arriveBy: at('21:34') });
  const waiting = askTrain(lookup, sample('transitousBoard'), at('19:20'));
  assert.equal('arriveDelayMinutes' in (await waiting.answer).value, false);
  assert.equal(waiting.http.requests.length, 1);

  const { answer, http } = underWay(lookup.params);
  assert.equal((await answer).value.arriveDelayMinutes, -1);
  assert.equal(http.requests.length, 2);
});

test('the stop is the one of the town in the title, whatever the station is called', async () => {
  assert.equal(await arrivalIn({ to: 'Schwerin', arriveBy: at('20:37') }), -5, 'Schwerin Hauptbahnhof');
  assert.equal(await arrivalIn({ to: 'Bützow', arriveBy: at('21:12') }), -3, 'Bützow, Bahnhof');
  assert.equal(await arrivalIn({ to: 'Rost', arriveBy: at('21:34') }), undefined, 'half a word is another town');
  assert.equal(await arrivalIn({ to: 'Kiel', arriveBy: at('21:34') }), undefined, 'the train does not go there');
});

test('of two stops in one town the one at the time in the calendar counts, and one that is left out does not', async () => {
  const trip = sample('transitousTrip');
  const stop = (name, planned, arrival, more) => ({ name, scheduledArrival: `2026-12-22T${planned}:00Z`, arrival: `2026-12-22T${arrival}:00Z`, ...more });
  trip.legs[0].intermediateStops.push(stop('Frankfurt(Main)Süd', '21:20', '21:40'), stop('Frankfurt (Main) Hbf', '21:30', '22:00'));
  assert.equal(await arrivalIn({ to: 'Frankfurt am Main', arriveBy: at('21:30') }, trip), 30);
  assert.equal(await arrivalIn({ to: 'Frankfurt', arriveBy: at('21:19') }, trip), 20);
  trip.legs[0].intermediateStops.at(-1).cancelled = true;
  assert.equal(await arrivalIn({ to: 'Frankfurt', arriveBy: at('21:30') }, trip), 20);
});

test('bus and train: minutes count from leaving home until the arrival that was asked for', async () => {
  const { answer, http } = way({ mode: 'public_transport' }, sample('transitousRide'));
  assert.deepEqual(await answer, {
    status: 'live', value: { mode: 'public_transport', minutes: 11, line: 'S7', lineAt: at('20:38') },
  });
  assert.equal(http.requests[0].params.arriveBy, true);
  assert.equal(http.requests[0].params.time, '2026-12-22T20:48:00.000Z');
});

test('a cancelled ride is replaced by the next best way with the same arrival', async () => {
  const answer = sample('transitousRide');
  answer.itineraries[1].legs[1].cancelled = true;
  assert.deepEqual(await way({ mode: 'public_transport' }, answer).answer, {
    status: 'scheduled', value: { mode: 'public_transport', minutes: 12, line: 'U5', lineAt: at('20:38') },
  });
});

test('a way that would arrive too late is no way', async () => {
  const answer = sample('transitousRide');
  answer.itineraries[1].endTime = '2026-12-22T20:49:00Z';
  assert.equal((await way({ mode: 'public_transport' }, answer).answer).value.line, 'U5');
});

test('one ride without live data makes the whole way a plan', async () => {
  const answer = sample('transitousRide');
  answer.itineraries[1].legs[3].realTime = false;
  assert.equal((await way({ mode: 'public_transport' }, answer).answer).status, 'scheduled');
});

test('a bus is called a bus, and a train loses its long number', async () => {
  const lineOf = async (mode, displayName) => {
    const answer = sample('transitousRide');
    Object.assign(answer.itineraries[1].legs[1], { mode, displayName });
    return (await way({ mode: 'public_transport' }, answer).answer).value.line;
  };
  assert.equal(await lineOf('BUS', '4'), 'Bus 4');
  assert.equal(await lineOf('TRAM', 'M5'), 'Tram M5');
  assert.equal(await lineOf('REGIONAL_RAIL', 'RE1 (73722)'), 'RE1');
});

test('a first ride without a name is still a ride: neither it nor the next one is named', async () => {
  const answer = sample('transitousRide');
  Object.assign(answer.itineraries[1].legs[1], { displayName: '', realTime: false });
  assert.deepEqual(await way({ mode: 'public_transport' }, answer).answer, { status: 'scheduled', value: { mode: 'public_transport', minutes: 11 } });
});

test('nobody chose how to travel: a short way is walked, a long one is ridden', async () => {
  assert.deepEqual((await way({}, sample('transitousWalk')).answer).value, { mode: 'walk', minutes: 3 });
  assert.equal((await way({}, sample('transitousRide')).answer).value.mode, 'public_transport');
});

test('no connection is unknown, not zero minutes', async () => {
  assert.deepEqual(await way({ mode: 'public_transport' }, { direct: [], itineraries: [] }).answer, { status: 'unknown', value: {} });
});

test('by car the roads are free, so the time is a plan that misses the traffic', async () => {
  const { answer, http } = way({ mode: 'car' }, sample('transitousCar'));
  assert.deepEqual(await answer, { status: 'scheduled', approximate: true, value: { mode: 'car', minutes: 5 } });
  assert.equal(http.requests[0].params.directModes, 'CAR');
  await assert.rejects(way({ mode: 'car' }, { direct: [], itineraries: [] }).answer, { kind: 'not_found' });
});
