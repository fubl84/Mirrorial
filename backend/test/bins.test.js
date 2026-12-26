const test = require('node:test');
const assert = require('node:assert/strict');
const { nextBins, withBinsByHand } = require('../src/brief/bins');
const { TIME_ZONE, at, createCalendar, look } = require('./briefCorpus/helper');
const { answer, words } = require('./briefCorpus/attacks');

// The bins whose dates the family has entered by hand: which days they are, and what the brief and the mirror make of them.

let rules;
test.before(async () => { rules = await import('../src/settings/bins.mjs'); });

const bin = (name, first, everyWeeks = 2, more = {}) => ({ id: name.toLowerCase(), name, color: '', first, everyWeeks, moved: [], ...more });
const daysOf = (each, from, to) => rules.collectionsOf([each], from, to).map(({ day }) => day);

// ---- the days ----

test('the rhythm goes on over the turn of the year and both changes of the clock', () => {
  const rest = bin('Restmüll', '2026-12-16');
  assert.deepEqual(daysOf(rest, '2026-12-16', '2027-01-31'), ['2026-12-16', '2026-12-30', '2027-01-13', '2027-01-27']);
  assert.deepEqual(daysOf(rest, '2027-03-15', '2027-04-15'), ['2027-03-24', '2027-04-07'], 'summer time begins on 28 March 2027');
  assert.deepEqual(daysOf(rest, '2027-10-20', '2027-11-15'), ['2027-10-20', '2027-11-03'], 'and ends on 31 October');
  const thursdays = daysOf(bin('Papier', '2026-01-01', 1), '2026-01-01', '2036-12-31');
  assert.equal(thursdays.length, 574);
  assert.ok(thursdays.every((day) => new Date(`${day}T12:00:00Z`).getUTCDay() === 4), 'for eleven years');
});

test('nothing is collected before the first date, however far away it is', () => {
  const tree = bin('Weihnachtsbaum', '2027-02-10', 8);
  assert.deepEqual(daysOf(tree, '2026-12-26', '2027-02-09'), []);
  assert.deepEqual(daysOf(tree, '2026-12-26', '2027-02-10'), ['2027-02-10'], 'both ends count');
  assert.deepEqual(rules.nextDates(tree, '2026-12-26', 2).map(({ day }) => day), ['2027-02-10', '2027-04-07']);
});

test('what is collected only once has that one day, and nothing before or after it', () => {
  const tree = bin('Weihnachtsbaum', '2027-01-09', 0);
  assert.deepEqual(daysOf(tree, '2026-12-26', '2028-12-31'), ['2027-01-09']);
  assert.deepEqual([daysOf(tree, '2026-12-26', '2027-01-08'), daysOf(tree, '2027-01-10', '2027-12-31')], [[], []]);
  assert.deepEqual(['2026-12-26', '2027-01-09', '2027-01-10'].map((today) => rules.nextDates(tree, today, 4).map(({ day }) => day)), [['2027-01-09'], ['2027-01-09'], []]);
  const before = { ...tree, moved: [{ from: '2027-01-09', to: '' }] };
  assert.deepEqual(daysOf(before, '2026-12-26', '2027-12-31'), ['2027-01-09'], 'a move from the time when it had a rhythm does not count');
});

test('a date can move, also into the days that are asked for and out of them, or be cancelled', () => {
  const paper = bin('Papier', '2026-12-04', 1, { moved: [{ from: '2026-12-25', to: '2026-12-28' }, { from: '2027-01-01', to: '' }] });
  assert.deepEqual(daysOf(paper, '2026-12-18', '2027-01-08'), ['2026-12-18', '2026-12-28', '2027-01-08']);
  assert.deepEqual(daysOf(paper, '2026-12-20', '2026-12-27'), []);
  assert.deepEqual(daysOf(paper, '2026-12-26', '2026-12-28'), ['2026-12-28']);
  assert.deepEqual(daysOf({ ...paper, moved: [{ from: '2026-12-25', to: '2027-01-01' }] }, '2026-12-25', '2027-01-01'), ['2027-01-01'], 'once, when it moves onto the next one');
});

test('with another first date an old move about a day without a collection does not count', () => {
  const moved = [{ from: '2026-12-25', to: '2026-12-28' }];
  assert.deepEqual(daysOf(bin('Papier', '2026-12-03', 1, { moved }), '2026-12-24', '2026-12-31'), ['2026-12-24', '2026-12-31']);
});

test('the next dates of one bin say what has become of each', () => {
  const paper = bin('Papier', '2026-12-04', 1, { moved: [{ from: '2026-12-25', to: '2026-12-28' }, { from: '2027-01-01', to: '' }, { from: '2026-12-11', to: '2026-12-12' }] });
  assert.deepEqual(rules.nextDates(paper, '2026-12-26', 3), [
    { planned: '2026-12-25', day: '2026-12-28' }, // it was planned for yesterday, and is still to come
    { planned: '2027-01-01', day: '' },
    { planned: '2027-01-08', day: '2027-01-08' },
  ]);
});

test('what an edit by hand has spoiled has no dates, and stops nothing', () => {
  for (const odd of [{ first: '' }, { first: 'bald' }, { first: '', everyWeeks: 0 }, { everyWeeks: -2 }, { moved: [{ from: '', to: 'x' }] }]) {
    const broken = { ...bin('Restmüll', '2026-12-16'), ...odd };
    assert.deepEqual(daysOf(broken, '2026-12-26', '2026-12-29'), []);
    assert.ok(rules.nextDates(broken, '2026-12-26', 3).length <= 3);
  }
});

// ---- names and colours ----

test('every usual bin has a colour that can be seen on a black mirror, in German and English', () => {
  const luminance = (color) => [1, 3, 5].map((from) => parseInt(color.slice(from, from + 2), 16) / 255)
    .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)).reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);
  const groups = [
    ['Restmüll', 'Restabfall', 'Hausmüll', 'Graue Tonne', 'General waste', 'Rubbish', 'Trash'],
    ['Biotonne', 'Biomüll', 'Braune Tonne', 'Food waste', 'Gartenabfall', 'Grünschnitt', 'Garden waste'],
    ['Papier', 'Altpapier', 'Papiertonne', 'Blaue Tonne', 'Paper recycling', 'Cardboard'],
    ['Gelber Sack', 'Gelbe Tonne', 'Yellow bin'],
    ['Wertstoffe', 'Wertstofftonne', 'Recycling'],
    ['Altglas', 'Glas', 'Glass'],
  ];
  const colors = groups.map((names) => {
    const [color, ...others] = new Set(names.map(rules.usualColorOf));
    assert.deepEqual(others, [], names.join());
    return color;
  });
  assert.equal(new Set(colors).size, groups.length, 'each kind has its own');
  for (const color of [...colors, rules.usualColorOf('Weihnachtsbaum')]) assert.ok((luminance(color) + 0.05) / 0.05 > 7, color);
});

test('two names can mean the same bin', () => {
  for (const [name, other] of [['Papier', 'Altpapier Abfuhr'], ['Gelber Sack', 'gelbe Tonne'], ['Sperrmüll', 'Sperrmüll Abholung']]) assert.ok(rules.isSameBin(name, other), `${name}, ${other}`);
  for (const [name, other] of [['Papier', 'Restmüll'], ['Food waste', 'Garden waste'], ['Sperrmüll', 'Weihnachtsbaum']]) assert.ok(!rules.isSameBin(name, other), `${name}, ${other}`);
});

// ---- the brief ----

const DAY = '2026-12-30'; // a Wednesday
const BEFORE = '2026-12-29';
const { allDay, timed } = createCalendar({ waste: 'Müllabfuhr', family: 'Familie' });
const household = (bins, more = {}) => ({ members: [], savedPlaces: [], calendarRoles: { waste: { role: 'info', info: 'bins', work: false } }, bins, ...more });
const lookAt = (time, bins, { day = BEFORE, events = [], home = household(bins), ...more } = {}) => {
  const now = at(day, time);
  return look({ events: withBinsByHand(events, { household: home, timeZone: TIME_ZONE }, { now, rules }), household: home, now, ...more });
};
const textAt = (...about) => lookAt(...about).text;
const REST = bin('Restmüll', DAY);
const PAPER = bin('Papier', DAY, 4);
const SACK = bin('Gelber Sack', DAY);

test('the brief says it from 17:00 the evening before, and until 08:00 in the morning', () => {
  assert.deepEqual(textAt('16:59', [REST]), []);
  assert.deepEqual(textAt('17:00', [REST]), ['Heute Abend Restmüll rausstellen']);
  assert.deepEqual(textAt('00:01', [REST], { day: DAY }), ['> Jetzt Restmüll rausstellen']);
  assert.deepEqual(textAt('07:59', [REST], { day: DAY }), ['> Jetzt Restmüll rausstellen']);
  assert.deepEqual(textAt('08:00', [REST], { day: DAY }), []);
  assert.deepEqual(textAt('17:00', [REST], { locale: 'en' }), ['Tonight Put out: Restmüll']);
  assert.deepEqual(textAt('17:00', [{ ...REST, moved: [{ from: DAY, to: '2026-12-31' }] }]), []);
  assert.deepEqual(textAt('17:00', [{ ...REST, moved: [{ from: DAY, to: '2026-12-31' }] }], { day: DAY }), ['Heute Abend Restmüll rausstellen']);
});

test('on the night in which the clock changes, too', () => {
  const [spring, autumn] = [bin('Restmüll', '2027-03-28', 1), bin('Restmüll', '2027-10-31', 1)];
  assert.deepEqual(textAt('17:00', [spring], { day: '2027-03-27' }), ['Heute Abend Restmüll rausstellen']);
  assert.deepEqual(textAt('07:59', [spring], { day: '2027-03-28' }), ['> Jetzt Restmüll rausstellen']);
  assert.deepEqual(textAt('08:00', [autumn], { day: '2027-10-31' }), []);
  assert.deepEqual(textAt('17:00', [autumn], { day: '2027-11-06' }), ['Heute Abend Restmüll rausstellen']);
});

test('several bins of one day are one line, from whatever calendar they come', () => {
  assert.deepEqual(textAt('18:00', [REST, PAPER]), ['Heute Abend Papier und Restmüll rausstellen']);
  assert.deepEqual(textAt('07:00', [REST, PAPER, SACK], { day: DAY }), ['> Jetzt Gelber Sack, Papier und Restmüll rausstellen']);
  assert.deepEqual(textAt('18:00', [], { events: [allDay(DAY, 1, 'Restmüll', 'waste'), allDay(DAY, 1, 'Papier Abholung', 'waste')] }), ['Heute Abend Papier und Restmüll rausstellen']);
  assert.deepEqual(textAt('18:00', [PAPER], { events: [allDay(DAY, 1, 'Biotonne', 'family')] }), ['Heute Abend Biotonne und Papier rausstellen']);

  const evening = ['18:30', '20:00'].map((time) => timed(BEFORE, time, '21:00', `Termin ${time}`, 'family'));
  const { text, left } = lookAt('17:30', [REST, PAPER, SACK], { events: evening });
  assert.equal(text.length, 3, 'there is room for the rest of the evening');
  assert.deepEqual(left.filter(({ why }) => why.startsWith('no room')), []);
});

test('a sentence of the family stays on the line of several bins', () => {
  const answers = [answer(words('Restmüll'), { remind: 'Tonne an die Straße' }), answer(words('Papier'), { remind: 'Tonne an die Straße' })];
  assert.deepEqual(textAt('18:00', [REST, PAPER], { answers }), ['Heute Abend Papier und Restmüll rausstellen / Tonne an die Straße']);
});

test('the line names all its entries, and a line without room says all of them', () => {
  const { basis } = lookAt('18:00', [REST, PAPER]);
  assert.deepEqual(basis.map(({ ids }) => ids), [[`bins-by-hand:papier:${DAY}`, `bins-by-hand:restmüll:${DAY}`]]);
  assert.deepEqual(lookAt('18:00', [REST, PAPER], { isOff: (signal) => signal === 'household' }).left.filter(({ why }) => why.startsWith('switched')).map(({ title }) => title), ['Papier und Restmüll']);
});

test('the same bin on one day from a calendar and by hand is there once', () => {
  const both = (title, calendarId = 'waste', more) => lookAt('18:00', [bin('Altpapier', DAY)], { events: [allDay(DAY, 1, title, calendarId, more)] }).text;
  assert.deepEqual(both('Papiertonne'), ['Heute Abend Papiertonne rausstellen']);
  assert.deepEqual(both('Papiertonne', 'family'), ['Heute Abend Papiertonne rausstellen'], 'in a calendar for everything too');
  assert.deepEqual(both('Restmüll'), ['Heute Abend Altpapier und Restmüll rausstellen']);
  assert.deepEqual(both('Papiertonne entfällt'), ['Morgen Papiertonne entfällt'], 'the waste company knows it better');
  assert.deepEqual(both('Papiertonne', 'waste', { status: 'cancelled' }), ['Heute Abend Altpapier rausstellen'], 'an entry that is gone says nothing');
  const leftOut = household([bin('Altpapier', DAY)], { calendarRoles: { waste: { role: 'ignore', info: null, work: false } } });
  assert.deepEqual(textAt('18:00', [], { home: leftOut, events: [allDay(DAY, 1, 'Papiertonne', 'waste')] }), ['Heute Abend Altpapier rausstellen']);
});

// ---- what the mirror gets for its part ----

const shownAt = (time, bins, more) => {
  const { entries } = lookAt(time, bins, more);
  return nextBins(entries, more?.home ?? household(bins), { now: at(more?.day ?? BEFORE, time), timeZone: TIME_ZONE, rules });
};

test('the part gets the days of the next weeks, each bin with its colour', () => {
  const next = shownAt('12:00', [{ ...REST, color: '#ec4899' }, bin('Glas', '2026-11-11', 8)]);
  assert.deepEqual(next.slice(0, 3), [
    { day: DAY, name: 'Restmüll', color: '#ec4899' },
    { day: '2027-01-06', name: 'Glas', color: '#2dd4bf' },
    { day: '2027-01-13', name: 'Restmüll', color: '#ec4899' },
  ]);
  assert.deepEqual(shownAt('23:59', [REST], { day: DAY })[0].day, DAY, 'to the end of the day');
  assert.deepEqual(shownAt('00:00', [REST], { day: '2026-12-31' })[0].day, '2027-01-13');
});

test('a calendar gives the dates, the family the colour, and what is cancelled or hidden is not there', () => {
  const events = [allDay(DAY, 1, 'Papier Abholung', 'waste'), allDay(DAY, 1, 'Altpapier', 'family'), allDay(DAY, 1, 'Restmüll entfällt', 'waste'), allDay(DAY, 1, 'Biotonne', 'waste')];
  const more = { events, answers: [answer(words('Biotonne'), { hide: true })] };
  assert.deepEqual(shownAt('12:00', [{ ...bin('Papiertonne', '2027-06-01'), color: '#a855f7' }], more), [{ day: DAY, name: 'Papier', color: '#a855f7' }]);
  assert.deepEqual(shownAt('12:00', [], { events }).map(({ name }) => name), ['Biotonne', 'Papier']);
});
