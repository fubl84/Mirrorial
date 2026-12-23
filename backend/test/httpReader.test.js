const test = require('node:test');
const assert = require('node:assert/strict');

const { createCalendar } = require('./briefCorpus/helper');
const { anthropicAnswer } = require('./helpers/fakeLlm');
const { eventually, startWeekMirror } = require('./helpers/weekMirror');

// The language model that reads the notes, over HTTP: what leaves the house, and what comes back onto the card.

const MODEL_URL = 'https://api.anthropic.com/v1/messages';
const TUESDAY = '2026-03-17';
const { timed } = createCalendar({ family: 'Familie', jonas_work: 'Jonas Arbeit', lena: 'Lena', roster: 'Dienstplan' });
const NOTED = {
  family: [
    timed(TUESDAY, '17:00', '18:30', 'MIAs Judo-Prüfung', 'family', {
      description: 'Treffpunkt 16:45 Uhr am Nordeingang. Bitte Judoanzug und Trinkflasche mitbringen!\nPapa Jonas Bergmann fährt, Bens Oma auch. Fragen an Frau Kaiser, Tel. 0171 1234567, kaiser@verein.example, https://verein.example/a?token=abc',
    }),
    timed(TUESDAY, '20:00', '21:00', 'Kaiser wegen Schlüssel', 'family', { description: 'Buchungscode: QX7RT2, <a href="https://verein.example/b">Link</a>' }),
  ],
  jonas_work: [timed(TUESDAY, '11:00', '12:00', 'Projekt Nordlicht', 'jonas_work', { description: 'Bitte Vertragsentwurf mitbringen', location: 'Turmzimmer' })],
  lena: [timed(TUESDAY, '14:00', '15:00', 'Mittag mit Mr. Smith', 'lena', { description: 'Lena und Jürgen reservieren bei Bergmannstraße 3' })],
};
// Nobody has said yet whose calendar this is.
const ROSTER = [timed(TUESDAY, '13:00', '14:00', 'Übergabe Zimmer Zwölf', 'roster', { description: 'Bitte Akten mitbringen' })];
const PRIVATE = /jonas|lena|mia|\bben|bens|juergen|jürgen|bergmann|papa|kaiser|smith|wolf|sommer|0171|1234567|qx7rt2|https?:|verein|abc|nordlicht|vertragsentwurf|turmzimmer|kundengespräch|quartalsplanung|workshop|daily|renate|übergabe|akten/i;

let mirror;
const questionIn = (body) => JSON.parse(JSON.parse(body).messages[0].content);
const bodies = () => mirror.network.requests.filter(({ url }) => url === MODEL_URL).map(({ body }) => body);
const readsJudo = (body) => {
  const { entries } = questionIn(body);
  return anthropicAnswer(JSON.stringify({
    items: entries.map(({ id, title }) => ({
      id, outdoor: false, outdoor_quote: '', who: [], namesake: false, ...(/Judo/.test(title) ? { bring: ['Judoanzug', 'Trinkflasche'], meet: 'Treffpunkt 16:45 Uhr' } : { bring: [], meet: '' }),
    })),
  }));
};
const useModel = async ({ privacyMode }) => {
  await mirror.save('connections', ({ services }) => { Object.assign(services.llm, { provider: 'anthropic', model: 'claude-haiku-5-5' }); });
  await mirror.save('brief', ({ services }) => { services.llm = { enabled: true, privacyMode }; });
};

test.before(async () => {
  mirror = await startWeekMirror();
  const feeds = mirror.calendars.feeds();
  mirror.calendars.set({ feeds: { ...feeds, roster: { name: 'Dienstplan', events: ROSTER }, ...Object.fromEntries(Object.entries(NOTED).map(([name, events]) => [name, { ...feeds[name], events: [...feeds[name].events, ...events] }])) } });
  const { sources } = (await mirror.readSettings()).sections.calendars.value;
  await mirror.setCalendars([...sources.map(({ id }) => id), 'roster'].map((id) => ({ id, url: mirror.calendars.urlOf(id) })));
  await mirror.save('people', ({ household: { members: [jonas] } }) => { Object.assign(jonas, { name: 'Jonas Bergmann', nickname: 'Papa, Jürgen' }); });
  await mirror.request('PUT', '/api/secrets/ai.anthropic', { token: mirror.token, body: { value: 'sk-secret-0123456789', untested: true } });
});
test.after(async () => { await mirror.close(); });

test('no name, no code, no address and nothing of work leaves the house, in no mode', async () => {
  mirror.network.answer = (url, params, body) => (url === MODEL_URL ? readsJudo(body) : mirror.answerAsPlanned(url, params));
  for (const [privacyMode, withNotes] of [['full', true], ['cloud-redacted', false]]) {
    const before = bodies().length;
    const entries = () => bodies().slice(before).flatMap((body) => questionIn(body).entries);
    await useModel({ privacyMode });
    mirror.goTo(TUESDAY, '10:00');
    await mirror.sync();
    await eventually(() => assert.ok(entries().some(({ title }) => /^P\d wegen Schlüssel$/.test(title)), privacyMode));
    bodies().slice(before).forEach((body) => assert.doesNotMatch(body, PRIVATE, privacyMode));
    const judo = entries().find(({ title }) => title === 'M3s Judo-Prüfung');
    if (withNotes) assert.match(judo.notes, /^Treffpunkt 16:45 Uhr am Nordeingang. Bitte Judoanzug und Trinkflasche mitbringen!\nM1 fährt, M4s Oma auch. Fragen an Frau P\d, Tel. , ,$/);
    else assert.deepEqual([judo, entries().filter((entry) => 'notes' in entry || 'location' in entry)], [undefined, []], 'about Mia, so without the notes there is nothing to ask');
  }
  const others = mirror.network.requests.filter(({ url }) => url !== MODEL_URL);
  assert.ok(others.length > 0);
  assert.doesNotMatch(JSON.stringify(others), /Judo|Kaiser|QX7RT2|Nordlicht|Turmzimmer/);
});

test('the settings page hears which calendars are taken for work', async () => {
  const { calendars } = await mirror.get('/api/calendars');
  assert.deepEqual(calendars.filter(({ looksLikeWork }) => looksLikeWork).map(({ summary }) => summary), ['Jonas Arbeit', 'Dienstplan']);
});

test('what it finds is on the card of the display, and the admin sees how it is doing', async () => {
  await useModel({ privacyMode: 'full' });
  mirror.goTo(TUESDAY, '15:45');
  await mirror.sync();
  await eventually(async () => assert.match((await mirror.cardText()).join('\n'), /17:00 MIAs Judo-Prüfung \/ Treffen um 16:45 · Judoanzug und Trinkflasche mitnehmen/));

  const stateOf = async () => (await mirror.get('/api/state')).connections.find(({ id }) => id === 'ai');
  const { state, code, lastAnswerAt } = await stateOf();
  assert.deepEqual([state, code, lastAnswerAt], ['works', null, '2026-03-17T09:00:00.000Z'], 'everything was read at ten already');
  assert.equal((await mirror.post('/api/connections/ai/test')).works, true);
  assert.doesNotMatch(bodies().at(-1), PRIVATE);

  mirror.network.answer = () => null;
  const failed = await mirror.post('/api/connections/ai/test');
  assert.deepEqual([failed.works, failed.code, failed.connection.state], [false, 'network', 'problem']);

  await useModel({ privacyMode: 'off' });
  await eventually(async () => assert.equal((await stateOf()).state, 'key_unused'));
});
