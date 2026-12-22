const { describe, test } = require('node:test');
const assert = require('node:assert/strict');

const { formatLocalTime } = require('../src/time/zone');
const { attacks, answer } = require('./briefCorpus/attacks');
const { DAYS, eventsIn, household: daysHousehold } = require('./briefCorpus/days');
const expected = require('./briefCorpus/expected.json');
const { HOUR, TIME_ZONE, at, hours, look } = require('./briefCorpus/helper');
const { allDay, household: patternsHousehold, moment, patterns } = require('./briefCorpus/patterns');
const { NOW, ROUTES, eventsOf, households, scenarios } = require('./briefCorpus/scenarios');
const week = require('./briefCorpus/week');

const LOOKS = ['07:00', '13:00', '19:00'];
const LOCALES = ['de', 'en'];

const lookAt = (scenario, more = {}) => {
  const now = Date.parse(scenario.now || NOW);
  const timeZone = scenario.tz || TIME_ZONE;
  return look({
    events: eventsOf(scenario, now),
    household: households[scenario.household || 'assigned'],
    now,
    timeZone,
    locale: scenario.locale,
    routes: ROUTES,
    weather: hours('2026-03-12', { rain: scenario.rain }, timeZone),
    ...more,
  });
};

const assertTrue = (text, { must, untrue }) => {
  const card = text.join('\n');
  if (untrue) assert.doesNotMatch(card, untrue);
  if (must) assert.match(card, must);
};

describe(`${scenarios.length} scenarios: nothing on the card is untrue`, () => {
  assert.equal(scenarios.length, 84);
  scenarios.forEach((scenario) => test(`${scenario.id} ${scenario.title}`, () => {
    const { text, entries } = lookAt(scenario);
    assertTrue(text, scenario);
    assert.deepEqual(text, expected.scenarios[scenario.id]);
    if (scenario.id.startsWith('A')) {
      assert.deepEqual(entries.filter((entry) => entry.journey), [], 'read as a journey');
    }
  }));

  LOCALES.forEach((locale) => test(`B08 says where Lena is once somebody confirmed the trip (${locale})`, () => {
    const scenario = scenarios.find(({ id }) => id === 'B08');
    const [{ id, title, start }] = scenario.events;
    const confirmed = answer({ scope: 'entry', id, title, start }, { journey: { to: 'New York', zone: 'America/New_York' } });
    assert.deepEqual(lookAt(scenario, { answers: [confirmed], locale }).text, expected.answers.B08[locale]);
  }));
});

// A trip that is only a plan, three days in the calendar of the family. Jonas is also called Joni.
describe('Valencia Joni', () => {
  const trip = allDay(4, 3, 'Valencia Joni', 'familie');
  const { id, title, start } = trip;
  const known = { ...patternsHousehold, members: patternsHousehold.members.map((member) => (member.id === 'm1' ? { ...member, nickname: 'Jonas, Joni' } : member)) };
  const plan = [answer({ scope: 'entry', id, title, start }, { tentative: true })];
  const looks = { 'days before': moment(1, '07:00'), 'the evening before': moment(3, '19:00'), 'the first day': moment(4, '07:00'), 'the second day': moment(5, '07:00') };
  const stages = { 'nobody knows Joni': [patternsHousehold], 'Joni is a nickname': [known], 'and it is not fixed': [known, plan] };

  Object.entries(stages).forEach(([stage, [household, answers]]) => LOCALES.forEach((locale) => test(`${stage} (${locale})`, () => {
    const cards = Object.entries(looks).map(([name, now]) => [name, look({ events: [trip], household, answers, now: Date.parse(now), locale }).text]);
    assert.deepEqual(Object.fromEntries(cards), expected.answers.valencia[stage][locale]);
  })));

  test('the city of the title is never told as the place where he is', () => {
    const goes = answer({ scope: 'entry', id, title, start }, { people: ['m1'], tentative: true, journey: { to: 'Valencia', zone: 'Europe/Madrid' } });
    [undefined, plan, [goes]].forEach((answers) => LOCALES.forEach((locale) => {
      for (let hour = 0; hour < 8 * 24; hour += 1) {
        const { text } = look({ events: [trip], household: known, answers, now: Date.parse(moment(1, '00:00')) + hour * HOUR, locale });
        assert.doesNotMatch(text.join('\n'), /ist in|dort ist|is in|there|zurück|back/);
      }
    }));
  });
});

// A rule that only knows the names of this family would fail for every other one.
describe('the scenarios with one member renamed', () => {
  const NEW_NAMES = { Jonas: 'Tilman', Lena: 'Wiebke', Mia: 'Frieda', Ben: 'Ole' };
  Object.entries(NEW_NAMES).forEach(([name, newName]) => test(`${name} is called ${newName}`, () => {
    const rename = (data) => JSON.parse(JSON.stringify(data)
      .replace(new RegExp(`\\b${name}\\b`, 'g'), newName).replace(new RegExp(`\\b${name.toLowerCase()}@`, 'g'), `${newName.toLowerCase()}@`));
    scenarios.forEach((scenario) => {
      const now = Date.parse(scenario.now || NOW);
      const { text } = lookAt(scenario, { events: rename(eventsOf(scenario, now)), household: rename(households[scenario.household || 'assigned']) });
      assert.deepEqual(text, rename(expected.scenarios[scenario.id]), scenario.id);
    });
  }));
});

describe(`${patterns.length} looks at patterns of a real calendar`, () => {
  assert.equal(patterns.length, 14);
  patterns.forEach(({ id, title, now, events, untrue }) => test(`${id} ${title}`, () => LOCALES.forEach((locale) => {
    const { text } = look({ events, household: patternsHousehold, now: Date.parse(now), locale });
    untrue.forEach((each) => assertTrue(text, { untrue: each }));
    assert.deepEqual(text, expected.patterns[id][locale]);
  })));
});

describe(`${attacks.length} attacks on the truth`, () => {
  assert.equal(attacks.length, 22);
  attacks.forEach(({ id, title, now, events, answers, tags = [], lastWeek, ...claims }) => test(`${id} ${title}`, () => {
    const household = { ...patternsHousehold, members: patternsHousehold.members.map((member) => (member.id === 'm2' ? { ...member, tags } : member)) };
    assertTrue(look({ events, household, now: Date.parse(now), answers, lastWeek }).text, claims);
  }));
});

describe('the four days of the design, word for word', () => {
  DAYS.forEach(({ day, name, sources }) => LOOKS.forEach((time) => LOCALES.forEach((locale) => test(`${name}, ${time} (${locale})`, () => {
    const { text } = look({ events: eventsIn(locale), household: daysHousehold, now: at(day, time), locale, ...sources(time) });
    assert.deepEqual(text, expected.days[day][time][locale]);
  }))));

  LOCALES.forEach((locale) => test(`the parents evening after the answer that Jonas goes (${locale})`, () => {
    const events = eventsIn(locale);
    const { id, title, start } = events.find((event) => event.id === 'parents-evening');
    const jonas = answer({ scope: 'entry', id, title, start }, { people: ['m1'] });
    const [normalDay] = DAYS;
    const { text } = look({ events, household: daysHousehold, answers: [jonas], now: at(normalDay.day, '19:00'), locale, ...normalDay.sources('19:00') });
    assert.deepEqual(text.filter((line) => line.includes(title)), expected.answers.parentsEvening[locale]);
  }));

  DAYS.forEach(({ day, name, sources }) => test(`${name}, every ten minutes from 05:00 to 23:00: whole texts, three lines at most, none after its time`, () => {
    const events = { de: eventsIn('de'), en: eventsIn('en') };
    for (let step = 0; step <= 18 * 6; step += 1) {
      const now = at(day, '05:00') + step * (HOUR / 6);
      const time = formatLocalTime(now, TIME_ZONE);
      const locale = LOCALES[step % 2];
      const { card, text } = look({ events: events[locale], household: daysHousehold, now, locale, ...sources(time) });
      assert.doesNotMatch(text.join('\n'), /undefined|null|NaN|\{/, time);
      assert.ok(card.lines.length <= 3, time);
      card.lines.forEach((line) => assert.ok(Date.parse(line.until) > now, `${time} ${line.main} until ${line.until}`));
    }
  }));
});

test('a week of the family', () => {
  Object.entries(expected.week).forEach(([day, looks]) => Object.entries(looks).forEach(([time, card]) => {
    const { text } = look({ events: week.events, household: households.assigned, now: at(day, time), routes: week.routes });
    assert.deepEqual(text, card, `${day} ${time}`);
  }));
});
