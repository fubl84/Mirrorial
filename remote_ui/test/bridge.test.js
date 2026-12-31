import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  afterEach, beforeEach, mock, test,
} from 'node:test';
import {
  asDrawn, connectPicture, findPart, placesOf, readQuestion, uprightSize, withPageHeld,
} from '../src/mirror/bridge.js';

const display = JSON.parse(readFileSync(new URL('../../backend/test/fixtures/contract/display.json', import.meta.url)));
const upright = { width: 1080, height: 1920 };
const sideways = { width: 1920, height: 1080 };

test('the picture may ask what the display asks, and nothing else', () => {
  const allowed = [
    ['GET', '/api/display/context?locale=de', '/api/display/context?locale=de'],
    ['GET', '/api/display/calendar/events', '/api/display/calendar/events'],
    ['GET', '/api/display/weather?lat=53.1&lon=8.8', '/api/display/weather?lat=53.1&lon=8.8'],
    ['GET', '/api/display/air?lat=53.1&lon=8.8', '/api/display/air?lat=53.1&lon=8.8'],
    ['GET', '/api/display/notes', '/api/display/notes'],
    ['GET', '/api/ha/entities?ids=light.flur_eg%2Csensor.bad', '/api/ha/entities?ids=light.flur_eg%2Csensor.bad'],
    ['POST', '/api/display/travel-time', '/api/display/travel-time'],
  ];
  for (const [method, path, asked] of allowed) {
    assert.equal(readQuestion({ method, path }), asked);
  }
  const refused = [
    ['POST', '/api/display/status'], ['POST', '/api/display/notes/note_1a2b3c4d/shown'], ['GET', '/api/notes'], ['DELETE', '/api/notes/note_1a2b3c4d'], ['POST', '/api/display/context'], ['GET', '/api/display/travel-time'], ['GET', '/api/settings'],
    ['POST', '/api/system/reboot'], ['DELETE', '/api/ha/entities'], ['GET', '/api/display/context/../../settings'],
    ['GET', '//example.org/api/display/context'], ['GET', 'https://example.org/api/display/context'], ['GET', 'http://'],
    ['GET', undefined], [undefined, undefined],
  ];
  for (const [method, path] of refused) {
    assert.equal(readQuestion({ method, path }), null, `${method} ${path}`);
  }
});

test('the picture never passes for the display on the wall', () => {
  assert.equal(readQuestion({ method: 'GET', path: '/api/display/context?locale=de&shown=ca03d16b' }), '/api/display/context?locale=de');
});

test('a mirror that is turned on its side stands upright in the picture', () => {
  assert.deepEqual(uprightSize(sideways, 90), upright);
  assert.deepEqual(uprightSize(sideways, 270), upright);
  assert.deepEqual(uprightSize(sideways, 0), sideways);
  assert.deepEqual(uprightSize(sideways, 180), sideways);
  assert.deepEqual(uprightSize({ width: null, height: null }, 90), upright, 'the display has never said how large it is');
  assert.deepEqual(uprightSize(null, 0), upright);
});

test('the places of the parts in points of the mirror', () => {
  const [clock, weather] = placesOf(display, upright);
  // 24 columns with 25 gaps of 8 points: 36.67 wide. 48 rows with 49 gaps: 31.83 high.
  assert.deepEqual([clock.id, clock.x, clock.y, Math.round(clock.w), Math.round(clock.h)], ['clock_1', 8, 8, 528, 351]);
  assert.deepEqual([weather.id, Math.round(weather.x), weather.y], ['weather_1', 544, 8]);
  assert.deepEqual(placesOf(display, sideways).map(({ id }) => id), ['clock_1', 'weather_1', 'brief_1', 'calendar_1', 'rotator_1']);
});

test('on a festive day any place is found where the picture would draw it', () => {
  const calculated = [{ id: 'clock', x: 0, y: 10, w: 90, h: 90 }, { id: 'calendar', x: 0, y: 110, w: 90, h: 290 }];
  const other = { x: 5, y: 200, w: 40, h: 100 };
  const usual = asDrawn(calculated, calculated);
  assert.deepEqual(usual(other), other);
  assert.deepEqual(usual({ ...other, h: 300 }), { ...other, h: 300 }, 'also below the last one');
  assert.deepEqual(asDrawn([], calculated)(other), other, 'before anything is drawn');
  // What reaches into the scene is cut off.
  const cut = asDrawn([calculated[0], { ...calculated[1], h: 240 }], calculated);
  assert.deepEqual([cut(other), cut({ ...other, h: 190 })], [other, { ...other, h: 150 }]);
  // Everything below the clock moves up.
  const moved = asDrawn([calculated[0], { ...calculated[1], y: 105, h: 232 }], calculated);
  assert.deepEqual([moved(calculated[1]), moved(calculated[0])], [{ ...calculated[1], y: 105, h: 232 }, calculated[0]]);
  assert.deepEqual(moved({ ...other, y: 255, h: 145 }), { ...other, y: 221, h: 116 });
});

test('a page of a part that takes turns is found in it, and can be held', () => {
  assert.equal(findPart(display, sideways, 'rotator_weather_1').id, 'rotator_1');
  assert.equal(findPart(display, sideways, 'weather_1').id, 'weather_1');
  assert.equal(findPart(display, upright, 'rotator_weather_1'), null, 'it is not on the mirror when that stands upright');

  const held = withPageHeld(display, 'rotator_weather_1');
  const pagesOf = (value) => findPart(value, sideways, 'rotator_1').config.modules.map(({ id }) => id);
  assert.deepEqual(pagesOf(held), ['rotator_weather_1']);
  assert.deepEqual(pagesOf(withPageHeld(display, 'rotator_1')), pagesOf(display));
  assert.deepEqual(held.gridLayouts.portrait, display.gridLayouts.portrait);
});

// A window that passes messages on, and a frame that keeps what it gets.
let listeners;
let received;
const frame = { postMessage: (message, origin) => received.push({ ...message, origin }) };
const fromFrame = (data, more = {}) => listeners.forEach((listen) => listen({ origin: 'http://mirror', source: frame, data: { from: 'mirror', ...data }, ...more }));

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout'] });
  listeners = new Set();
  received = [];
  globalThis.window = {
    location: { origin: 'http://mirror' },
    addEventListener: (type, listen) => listeners.add(listen),
    removeEventListener: (type, listen) => listeners.delete(listen),
  };
});
afterEach(() => {
  mock.timers.reset();
  delete globalThis.window;
});

const connect = (more = {}) => connectPicture({ getFrame: () => frame, ask: async () => ({ status: 200, body: {} }), onShown: () => {}, onLate: () => {}, ...more });

test('the next picture waits until the last one is drawn, and only the newest goes out', () => {
  const drawn = [];
  const picture = connect({ onShown: (rects) => drawn.push(rects) });
  picture.show({ config: 'a' });
  assert.deepEqual(received, [], 'the frame is not ready yet');
  fromFrame({ type: 'ready' });
  picture.show({ config: 'b' });
  picture.show({ config: 'c' });
  assert.deepEqual(received, [{ to: 'mirror', type: 'show', seq: 1, config: 'a', origin: 'http://mirror' }]);
  fromFrame({ type: 'shown', seq: 1, rects: ['of a'] });
  assert.deepEqual(received.slice(1).map(({ seq, config }) => [seq, config]), [[2, 'c']]);
  fromFrame({ type: 'shown', seq: 2, rects: ['of c'] });
  assert.deepEqual(drawn, [['of a'], ['of c']]);
  assert.equal(received.length, 2);
});

test('a party that begins later moves everything, and the page hears of it', () => {
  const drawn = [];
  const picture = connect({ onShown: (rects) => drawn.push(rects) });
  fromFrame({ type: 'ready' });
  picture.show({ config: 'a' });
  fromFrame({ type: 'moved', rects: ['of the one before'] });
  assert.deepEqual(drawn, [], 'the picture that is waited for says it itself');
  fromFrame({ type: 'shown', seq: 1, rects: ['usual'] });
  fromFrame({ type: 'moved', rects: ['with the party'] });
  assert.deepEqual(drawn, [['usual'], ['with the party']]);
});

test('a frame hears of a new note as soon as it is ready', () => {
  const picture = connect();
  picture.showNotes();
  assert.deepEqual(received, [], 'it asks for them by itself when it starts');
  fromFrame({ type: 'ready' });
  picture.showNotes();
  assert.deepEqual(received, [{ to: 'mirror', type: 'notes', origin: 'http://mirror' }]);
});

test('the same picture goes out once, and again when the frame starts anew', () => {
  const picture = connect();
  fromFrame({ type: 'ready' });
  picture.show({ config: { a: 1 } });
  fromFrame({ type: 'shown', seq: 1, rects: [] });
  picture.show({ config: { a: 1 } });
  assert.equal(received.length, 1);
  fromFrame({ type: 'ready' });
  assert.deepEqual(received.map(({ config }) => config), [{ a: 1 }, { a: 1 }]);
});

test('a picture that is not drawn after 20 seconds is late, the first one and every other', () => {
  let late = 0;
  const picture = connect({ onLate: () => { late += 1; } });
  picture.show({ config: 'a' });
  mock.timers.tick(19999);
  assert.equal(late, 0);
  mock.timers.tick(1);
  assert.equal(late, 1, 'the frame has never said that it is ready');

  fromFrame({ type: 'ready' });
  fromFrame({ type: 'shown', seq: 1, rects: [] });
  mock.timers.tick(60000);
  assert.equal(late, 1, 'nothing is waited for');

  picture.show({ config: 'b' });
  mock.timers.tick(15000);
  picture.show({ config: 'c' });
  mock.timers.tick(5000);
  assert.equal(late, 2, 'counted from the first one that was not drawn');

  fromFrame({ type: 'shown', seq: 2, rects: [] });
  mock.timers.tick(20000);
  assert.equal(late, 3, 'the newest one was sent and is not drawn');

  const other = connect({ onLate: () => { late += 1; } });
  other.show({ config: 'a' });
  other.close();
  mock.timers.tick(60000);
  assert.equal(late, 3, 'nobody waits after the end');
});

test('an answer goes back with the number of the question, a question that is not allowed gets none', async () => {
  const asked = [];
  const ask = async (...question) => {
    asked.push(question);
    return { status: 503, body: { error: 'no' } };
  };
  connect({ ask });
  fromFrame({ type: 'ask', id: 1, method: 'POST', path: '/api/display/status', body: { width: 5 } });
  fromFrame({ type: 'ask', id: 2, method: 'POST', path: '/api/display/travel-time', body: { items: [] } });
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(asked, [['POST', '/api/display/travel-time', { items: [] }]]);
  assert.deepEqual(received, [{ to: 'mirror', type: 'answer', id: 2, status: 503, body: { error: 'no' }, origin: 'http://mirror' }]);
});

test('only the frame itself is listened to, and nobody any more after the end', async () => {
  const picture = connect();
  picture.show({ config: 'a' });
  fromFrame({ type: 'ready' }, { origin: 'http://example.org' });
  fromFrame({ type: 'ready' }, { source: {} });
  fromFrame({ type: 'ready', from: 'somebody' });
  listeners.forEach((listen) => listen({ origin: 'http://mirror', source: frame, data: null }));
  assert.deepEqual(received, []);
  picture.close();
  fromFrame({ type: 'ready' });
  assert.deepEqual(received, []);
});
