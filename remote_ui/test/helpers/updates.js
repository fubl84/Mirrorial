import process from 'node:process';

// Plays a mirror that updates itself, as long as the backend of the tests cannot: the answers of /api/updates, and a job that goes
// through its phases when a test says so. Everything else still comes from the backend. A test tells it what happens to the mirror
// and never what the page has to show, so the same tests can run with the backend itself: only this file knows how it is played.

const LATE = Number(process.env.MIRRORIAL_LATE) || 0;
const pause = (time) => new Promise((resolve) => { setTimeout(resolve, time); });
const said = (title, text) => ({ title, text });

export const NEWS = {
  '2.2.0': { version: '2.2.0', date: '2026-12-26', de: [said('Tageszeiten.', 'Nachts ist der Spiegel dunkel.')], en: [said('Times of day.', 'At night the mirror is dark.')] },
  '2.3.0': {
    version: '2.3.0',
    date: '2026-12-30',
    de: [said('Updates.', 'Der Spiegel sagt dir, wenn es eine neue Version gibt. Schau unter **System > Version und Updates**.')],
    en: [said('Updates.', 'The mirror tells you when there is a new version. Look under **System > Version and updates**.')],
  },
  '2.4.0': {
    version: '2.4.0',
    date: '2027-01-10',
    de: [said('Einkaufsliste.', 'Ein neues Tile zeigt, was fehlt. Wer etwas aufbraucht, trägt es vom Handy aus ein.'), said('Größere Schrift.', 'Die Uhr lässt sich jetzt auch vom Sofa aus lesen.')],
    en: [said('Shopping list.', 'A new tile shows what is missing. Whoever uses something up adds it from a phone.'), said('Larger text.', 'You can now read the clock from the sofa.')],
  },
};
const offerOf = (version) => ({ version, releasedAt: '2027-01-10T10:00:00Z', size: 25_600_000, news: [NEWS[version]] });

const ago = (time) => new Date(Date.now() - time).toISOString();
const HOUR = 60 * 60_000;

//   mirror   of startMirror()
//   version  that it has at the start
// -> the player:
//   in(browser)     the same browser, and every page in it sees this mirror
//   answer          of GET /api/updates, a test can change everything in it
//   finds           the offer that the next question to the server brings, or a problem as a text
//   posts           [{ path, body }], what somebody has pressed
//   goes(phase, more)   the job goes on to this phase
//   leaves(), returns(version)   the mirror goes away for the change, and is back with this version
//   ends(code)      the job is over: without a code it worked, and else the mirror runs with the version before
//   losesAnswers    so many answers to a press of a button get lost. With `isLostOnTheWay` the mirror never heard of it
export const playUpdates = (mirror, { version = '2.3.0', offer = null } = {}) => {
  const answer = { version, news: [NEWS[version]], askedAt: ago(3 * HOUR), problem: null, offer: offer && offerOf(offer), hindrance: null, job: null, before: null };
  const player = { answer, finds: null, posts: [], losesAnswers: 0, isLostOnTheWay: false, offerOf };
  const isGoing = () => answer.job && !['done', 'failed'].includes(answer.job.phase);
  const begin = (kind, to) => {
    answer.job = { kind, from: answer.version, to, phase: 'waiting', share: null, startedAt: new Date().toISOString(), endedAt: null, code: null };
    return [202, answer];
  };
  const refuse = (status, code) => [status, { error: code, code }];
  const ACTIONS = {
    ask: () => {
      const isProblem = typeof player.finds === 'string';
      Object.assign(answer, { askedAt: new Date().toISOString(), problem: isProblem ? player.finds : null }, isProblem ? {} : { offer: player.finds });
      return [200, answer];
    },
    install: (body) => {
      if (isGoing()) return refuse(409, 'busy');
      if (!answer.offer || body.version !== answer.offer.version) return refuse(409, 'no_offer');
      return answer.hindrance ? refuse(400, answer.hindrance) : begin('update', body.version);
    },
    back: () => {
      if (isGoing()) return refuse(409, 'busy');
      return answer.before ? begin('back', answer.before.version) : refuse(409, 'no_offer');
    },
  };
  const serve = async (route) => {
    const request = route.request();
    if (LATE) await pause(LATE);
    if (mirror.trouble.isDown) return route.abort('connectionrefused');
    if (request.method() === 'GET') return route.fulfill({ json: answer });
    const [, path] = /\/api\/updates\/(\w+)$/.exec(request.url());
    const isLost = player.losesAnswers > 0;
    if (isLost) player.losesAnswers -= 1;
    if (isLost && player.isLostOnTheWay) return route.abort('connectionreset');
    const body = request.postDataJSON();
    player.posts.push({ path, body });
    const [status, json] = ACTIONS[path](body);
    return isLost ? route.abort('connectionreset') : route.fulfill({ status, json });
  };
  return Object.assign(player, {
    in: (browser) => ({
      newContext: async (options) => {
        const context = await browser.newContext(options);
        await context.route(/\/api\/updates(\/\w+)?$/, (route) => serve(route).catch(() => {})); // the page has left before the answer
        return context;
      },
    }),
    goes: (phase, more = {}) => { Object.assign(answer.job, { phase, share: phase === 'loading' ? 0 : null }, more); },
    leaves: () => { mirror.trouble.isDown = true; },
    returns: (now) => {
      if (now !== answer.version) Object.assign(answer, { before: { version: answer.version }, version: now, news: [NEWS[now]], offer: null });
      mirror.trouble.isDown = false;
    },
    ends: (code = null) => { Object.assign(answer.job, { phase: code ? 'failed' : 'done', share: null, code, endedAt: new Date().toISOString() }); },
  });
};
