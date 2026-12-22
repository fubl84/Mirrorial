// What only the family can know becomes a question for the admin, but only when an answer would change a card. So every
// answer is tried on the cards of the days in question.

const { createHash } = require('crypto');
const { setImmediate: nextTurn } = require('timers/promises');
const { addDaysToKey } = require('../time/zone');
const { composeCard } = require('./card');
const { createEntryReader, wallTime } = require('./entries');
const { seriesIdOf } = require('./entryRules');
const { hasPhrase } = require('./text');
const { membersOf } = require('./who');

const DAY = 24 * 3600000;
const ASK_WITHIN = 7 * DAY;
const MAX_OPEN = 3;
const MAX_TRIED = 8;
const TRIP_WORDS = ['Dienstreise', 'Geschäftsreise', 'Reise', 'business trip', 'trip'];

const isOpen = (entry, now) => entry.label && !entry.cancelled && !entry.hide && !entry.nobody && !entry.skip && !['info', 'ignore'].includes(entry.role)
  && entry.end > now && entry.start - now < ASK_WITHIN;

const asksWho = (entry, now) => entry.start > now && !entry.busy.some((person) => !person.child)
  && !(entry.often && entry.about.length) && !['bins', 'pickup'].includes(entry.kind.value);

const asksTrip = (entry) => entry.allDay && entry.days >= 2 && !entry.journey && !entry.staysHome && entry.about.length === 1
  && TRIP_WORDS.some((word) => hasPhrase(entry.title, word));

const matchOf = (event) => (event.isRecurring
  ? { scope: 'series', uid: seriesIdOf(event), title: event.title }
  : { scope: 'entry', id: event.id, title: event.title, start: event.start });

const idOf = (kind, match) => createHash('sha1').update(JSON.stringify([kind, match])).digest('hex').slice(0, 12);

// It takes many cards, and the one thread also serves the display. So before each of them everybody else gets a turn.
//   isOff, routineIsSingle  see composeCard() and createEntryReader()
const buildQuestions = async ({ events, household, rules, readings = new Map(), isOff, routineIsSingle, now, timeZone }) => {
  const members = membersOf(household, now, timeZone).filter((member) => !member.isPrivate);
  const { entries, withRule } = createEntryReader({ events, household, rules, readings, routineIsSingle, timeZone, now });
  const cardAt = async (look, withEntries) => {
    await nextTurn();
    return JSON.stringify(composeCard({ entries: withEntries, household, isOff, now: look, timeZone, locale: 'en' }).card);
  };
  const cards = new Map(); // look -> the card without an answer
  const isChanged = async (look, withEntries) => {
    if (!cards.has(look)) cards.set(look, await cardAt(look, entries));
    return await cardAt(look, withEntries) !== cards.get(look);
  };

  // Every kind of question: which answers there are, and the moments at which somebody would see the difference.
  const kinds = {
    who: {
      asks: (entry) => asksWho(entry, now),
      answers: (entry) => [
        ...members.filter((member) => !entry.about.length || !member.child).map(({ id }) => ({ name: id, says: { people: [id] } })),
        { name: 'nobody', says: { nobody: true } },
      ],
      looks: ({ day }) => [wallTime(addDaysToKey(day, -1), '19:00', timeZone), wallTime(day, '07:00', timeZone)],
      // "Nobody" alone would only take an entry away that somebody put into the calendar.
      isWorthIt: (changes) => changes.some((name) => name !== 'nobody'),
    },
    trip: {
      asks: asksTrip,
      answers: (entry) => [{ name: 'yes', says: { journey: { to: entry.label, zone: '' } } }],
      looks: ({ day, days }) => Array.from({ length: days }, (_, index) => wallTime(addDaysToKey(day, index), '07:00', timeZone)),
      isWorthIt: (changes) => changes.length > 0,
    },
  };

  const candidates = entries.filter((entry) => isOpen(entry, now)).flatMap((entry) => {
    const event = events.find(({ id }) => id === entry.id);
    return Object.keys(kinds).filter((kind) => kinds[kind].asks(entry)).map((kind) => {
      const match = matchOf(event);
      return { id: idOf(kind, match), kind, entry, event, match };
    });
  });
  const once = candidates.filter(({ id }, index) => candidates.findIndex((other) => other.id === id) === index);

  const questions = [];
  for (const { id, kind, entry, event, match } of once.slice(0, MAX_TRIED)) {
    const { answers, looks, isWorthIt } = kinds[kind];
    const ahead = looks(entry).filter((look) => look >= now);
    const moments = ahead.length ? ahead : [now];
    const changes = [];
    for (const { name, says } of answers(entry)) {
      const answered = withRule({ id: 'try', origin: 'answer', createdAt: new Date(now).toISOString(), enabled: true, match, ...says });
      for (const look of moments) {
        if (await isChanged(look, answered)) {
          changes.push(name);
          break;
        }
      }
    }
    if (isWorthIt(changes)) {
      questions.push({
        id,
        kind,
        eventId: event.id,
        title: event.title,
        start: entry.start,
        calendar: event.calendarSummary || '',
        repeats: event.isRecurring === true,
        match,
        suggested: kind === 'who' ? readings.get(event.id)?.who || [] : [],
        changes,
      });
    }
    if (questions.length === MAX_OPEN) break;
  }
  return questions;
};

module.exports = { buildQuestions };
