const test = require('node:test');
const assert = require('node:assert/strict');
const { chosenOf, departuresAt, linesOf, readRows } = require('../src/departures/board');
const { endName, stopName } = require('../src/departures/names');
const { row } = require('./helpers/board');
const { sample } = require('./helpers/live');

// What leaves at a stop, out of what Transitous says. The questions to it are in departures.test.js.

const STERN = { name: 'Am Stern', town: 'Bremen' };
const at = (time) => `2026-03-18T${time}+01:00`;
const berlinTime = (time) => new Date(time).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
const board = (rows, stop = STERN) => departuresAt(readRows(rows), stop);
const told = (departures) => departures.map(({ at: leaves, planned, line, to, isLive, isCancelled }) => [
  berlinTime(planned), `${line} ${to}`, isCancelled ? 'cancelled' : isLive ? `+${(leaves - planned) / 60000}` : 'planned',
].join(' | '));

test('the platforms of a stop are one stop, and the stop beside it is another', () => {
  const rows = [
    row({ at: at('07:05'), line: '6', to: 'Universität', turn: 0 }),
    row({ at: at('07:06'), line: '6', to: 'Flughafen', turn: 1, stop: 'Am Stern (Bremen)' }),
    row({ at: at('07:07'), line: '24', to: 'Neue Vahr-Nord', stop: 'Am Stern', mode: 'BUS' }),
    row({ at: at('07:08'), line: '8', to: 'Huchting', stop: 'Bremen Am Stern/Schule' }),
  ];
  assert.deepEqual(told(board(rows)), ['07:05 | 6 Universität | planned', '07:06 | 6 Flughafen | planned', '07:07 | 24 Neue Vahr-Nord | planned']);
  assert.deepEqual(told(board(rows, { name: 'Bremen Am Stern/Schule', town: 'Bremen' })), ['07:08 | 8 Huchting | planned']);
});

test('a stop that has a new name is found by its spot, and one farther away is not taken for it', () => {
  const from = (name, lat, one) => ({ ...one, place: { ...one.place, name, lat } });
  const rows = [
    from('Bremen Am Stern/Parkallee', 53.0899, row({ at: at('07:05'), line: '6', to: 'Universität' })), from('Bremen Am Stern/Parkallee', 53.0904, row({ at: at('07:06'), line: '6', to: 'Flughafen', turn: 1 })),
    from('Bremen Lindenweg', 53.0903, row({ at: at('07:07'), line: '8', to: 'Huchting' })),
  ];
  const spot = { lat: 53.0897, lon: 8.8372 };
  assert.deepEqual(told(board(rows, { ...STERN, ...spot })), ['07:05 | 6 Universität | planned', '07:06 | 6 Flughafen | planned']);
  assert.deepEqual(board(rows, { ...STERN, ...spot, lat: 53.0890 }), []);
  assert.deepEqual(told(board([...rows, row({ at: at('07:09'), line: '24', to: 'Rablinghausen' })], { ...STERN, ...spot })), ['07:09 | 24 Rablinghausen | planned'], 'the name counts first');
});

test('Bremen Hauptbahnhof as it was: trams, buses and trains, and each of them once', () => {
  const departures = board(sample('transitousBremen').stopTimes, { name: 'Hbf', town: 'Bremen' });
  assert.deepEqual(told(departures), [
    '15:31 | 6 Flughafen | planned',
    '15:32 | 1 Bf Mahndorf | planned',
    '15:17 | ICE Hamburg-Altona | +15',
    '15:33 | RS2 Twistringen | +0',
    '15:34 | 1 Huchting | planned',
    '15:34 | 6 Universität | planned',
    '15:35 | 670 Osterholz-Scharmbeck Bahnhof (Bus) | +0',
    '15:38 | 24 Neue Vahr-Nord | planned',
    '15:39 | 4 Lilienthal | planned',
    '15:39 | 24 Rablinghausen / Lankenauer Höft | planned',
    '15:40 | RS2 Bremerhaven-Lehe | +0',
    '15:42 | 4 Arsten | planned',
    '15:43 | ICE Basel SBB | +1',
    '15:53 | IC56 Emden Hbf | +0', // one timetable calls it IC 2038
  ]);
  assert.deepEqual(departures.filter(({ platform }) => platform).map(({ line, platform }) => `${line} ${platform}`), ['ICE 10', 'ICE 10', 'IC56 2']);
});

test('Berlin Alexanderplatz as it was: a train that two timetables know is shown once, with what the better one knows', () => {
  const departures = board(sample('transitousAlexanderplatz').stopTimes, { name: 'Alexanderplatz', town: 'Berlin' });
  assert.deepEqual(told(departures).filter((text) => /\| R/.test(text)), [
    '15:35 | RE1 Brandenburg Hbf | +9',
    '15:48 | RB14 Nauen, Bahnhof | +0',
    '15:53 | RE7 Senftenberg, Busbahnhof | cancelled', // the other timetable has not heard of it
    '15:54 | RE1 Magdeburg Hbf | planned',
    '16:01 | RB14 Ostbahnhof | planned',
    '16:06 | RE1 Frankfurt (Oder) | planned',
    '16:08 | RE7 Dessau Hbf | cancelled',
    '16:22 | RE1 Frankfurt (Oder) | cancelled',
  ]);
  assert.equal(departures.some(({ line }) => line === 'M4'), false, 'the trams leave from the stops around it');
});

test('both directions are there also in the same minute, and two buses that are really two stay two', () => {
  const rows = [
    row({ at: at('07:05'), line: '6', to: 'Universität', turn: 0 }),
    row({ at: at('07:05'), line: '6', to: 'Flughafen', turn: 1 }),
    row({ at: at('07:06'), line: '6', to: 'Flughafen', turn: 1 }),
    row({ at: at('07:06'), line: 'RE1', to: 'Norddeich', mode: 'REGIONAL_RAIL', number: '4401' }),
    row({ at: at('07:06'), line: 'RE1', to: 'Wilhelmshaven', mode: 'REGIONAL_RAIL', number: '4403' }), // it parts on the way
    row({ at: at('07:09'), line: '24', to: 'Rablinghausen', isCancelled: true }),
    row({ at: at('07:09'), line: '24', to: 'Rablinghausen' }), // the bus that comes instead
  ];
  assert.deepEqual(told(board(rows)), [
    '07:05 | 6 Flughafen | planned', '07:05 | 6 Universität | planned', '07:06 | 6 Flughafen | planned', '07:06 | RE1 Norddeich | planned',
    '07:06 | RE1 Wilhelmshaven | planned', '07:09 | 24 Rablinghausen | cancelled', '07:09 | 24 Rablinghausen | planned',
  ]);
});

test('what nobody can board is not there, and what does not run is', () => {
  const rows = [
    row({ at: at('07:05'), line: '6', to: 'Depot', more: { pickupDropoffType: 'NOT_ALLOWED' } }),
    row({ at: at('07:06'), line: '6', to: 'Universität', isCancelled: true }),
  ];
  assert.deepEqual(told(board(rows)), ['07:06 | 6 Universität | cancelled']);
});

test('a cancelled one keeps the time of the timetable, also when somebody has said how late it was', () => {
  const [departure] = board([row({ at: at('07:06'), line: 'RE1', to: 'Hannover Hbf', mode: 'REGIONAL_RAIL', late: 20, isCancelled: true })]);
  assert.deepEqual([departure.at, departure.isLive, departure.isCancelled], [departure.planned, false, true]);
});

test('a train says its platform, and a tram, a bus and a word that is no platform do not', () => {
  const platformOf = (more) => board([row({ at: at('07:05'), line: 'X', to: 'Verden', ...more })])[0].platform;
  assert.equal(platformOf({ mode: 'REGIONAL_RAIL', platform: '10' }), '10');
  assert.equal(platformOf({ mode: 'SUBURBAN', platform: '3 (S1)' }), '3');
  assert.equal(platformOf({ mode: 'BUS', platform: 'Pos. 24' }), '');
  assert.equal(platformOf({ mode: 'REGIONAL_RAIL', platform: 'Bahnsteig Mitte' }), '');
  assert.equal(platformOf({ mode: 'REGIONAL_RAIL' }), '');
});

const STERN_ROWS = [
  row({ at: at('07:05'), line: '6', to: 'Universität', turn: 0 }),
  row({ at: at('07:15'), line: '6', to: 'Riensberg', turn: 0 }), // ends earlier
  row({ at: at('07:06'), line: '6', to: 'Flughafen', turn: 1 }),
  row({ at: at('07:07'), line: '24', to: 'Neue Vahr-Nord', turn: 0 }),
  row({ at: at('07:08'), line: '24', to: 'Rablinghausen', turn: 1 }),
];

test('chosen lines and directions: everything of the same direction comes with them', () => {
  const chosen = (lines) => told(chosenOf(board(STERN_ROWS), lines)).map((text) => text.split(' | ')[1]);
  assert.equal(chosen([]).length, 5);
  assert.deepEqual(chosen([{ id: '6', to: [] }]), ['6 Universität', '6 Flughafen', '6 Riensberg']);
  assert.deepEqual(chosen([{ id: '6', to: ['Universität'] }]), ['6 Universität', '6 Riensberg']);
  assert.deepEqual(chosen([{ id: '6', to: ['Flughafen'] }, { id: '24', to: ['Rablinghausen'] }]), ['6 Flughafen', '24 Rablinghausen']);
  assert.deepEqual(chosen([{ id: '4', to: [] }]), []);
});

test('what can be chosen: each line once, with its directions', () => {
  assert.deepEqual(linesOf(board(STERN_ROWS)), [
    { line: '6', ways: [['Flughafen'], ['Riensberg', 'Universität']] },
    { line: '24', ways: [['Neue Vahr-Nord'], ['Rablinghausen']] },
  ]);
  const berlin = linesOf(board(sample('transitousAlexanderplatz').stopTimes, { name: 'Alexanderplatz', town: 'Berlin' }));
  assert.deepEqual(berlin.find(({ line }) => line === 'U5').ways, [['Hbf'], ['Kaulsdorf-Nord', 'Hönow']]);
});

test('names as they are said there', () => {
  assert.equal(stopName('Bremen Hauptbahnhof', { town: 'Bremen', zone: 'Europe/Berlin' }), 'Hauptbahnhof');
  const inBremen = (name) => endName(name, { town: 'Bremen', zone: 'Europe/Berlin' });
  assert.deepEqual(['Bremen Hauptbahnhof', 'Bremen-Farge', 'Bremen', 'Am Stern, Bremen', 'Bremerhaven-Lehe', 'Hamburg Hauptbahnhof'].map(inBremen), ['Hbf', 'Bremen-Farge', 'Bremen', 'Am Stern', 'Bremerhaven-Lehe', 'Hamburg Hbf']);
  assert.equal(endName('S+U Alexanderplatz Bhf (Berlin)', { town: 'Berlin', zone: 'Europe/Berlin' }), 'Alexanderplatz');
  assert.equal(endName('S Congress Ave', { town: 'Austin', zone: 'America/Chicago' }), 'S Congress Ave');
});
