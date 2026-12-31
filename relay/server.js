import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import {
  QUESTION_LASTS, addressOf, createQuestions, is, isSame, isSigned,
} from './checks.js';
import { createCounter, createVisitors } from './limits.js';
import { openStore } from './store.js';

// The relay: phones leave closed notes here, and the mirror fetches them. It cannot open them, and it does not have to be trusted: the
// mirror checks everything again. Every question is a POST with JSON.
//
//   from a phone   /1/pair     { to, slot, enc, ct }                           asks to be let in, once for each slot
//                  /1/note     { v, to, from, id, until, enc, ct }, signed     a closed note, or that one is to be taken away
//                  /1/status   { to, from, at }, signed                        -> { signKey, receipts: [{ body, signature }] }
//   from a mirror  /1/hello    {}                                              -> { question }
//                  /1/login    { signKey, sealKey, question, word }, signed    -> { session }
//                  /1/phones   { phones: [[id, key]], slot, slotEnds }
//                  /1/letters  { got: [id], receipts: [...], wait }            -> { letters }, as soon as there is one
//                  /1/leave    {}
//
// A signature stands in the header `X-Signature`, over the body as it is, and the session in `Authorization`. A wrong address, a wrong
// key, a removed phone, a used slot and a wrong word all get the same answer, so nobody can search for mirrors.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const LIMITS = {
  body: 4096, // bytes from a phone
  mirrorBody: 65_536,
  visitor: { most: 300, time: MINUTE },
  // A mirror that is in counts for itself and not as a visitor: whoever floods the relay from the same address does not stop it.
  session: { most: 120, time: MINUTE },
  // Twice as many as the mirror shows in an hour, because each note can be taken away too, and here both look the same.
  phone: { most: 20, time: HOUR },
  mirror: { most: 60, time: HOUR },
  waiting: 20,
  phones: 10,
  mirrors: 200,
  longest: 49 * HOUR + 5 * MINUTE, // "Tomorrow too", in the night in which the clocks go back
  slot: 11 * MINUTE,
  wait: 290, // seconds. Less than the five minutes that a proxy is told to wait
  atOnce: 10, // letters
};

const REFUSED = [403, { error: 'refused' }];
const UNREADABLE = [400, { error: 'unreadable' }];
const TOO_MANY = [429, { error: 'too_many' }];

const read = (text) => {
  try {
    const value = JSON.parse(text);
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
};

//   file     of the database
//   word     what a mirror has to know before it is taken
//   proxies  whose X-Forwarded-For counts
//   gate     what the proxy adds to every question in the header `X-Mirrorial-Gate`. With it, nobody who goes around the proxy is heard
export const createRelay = ({
  file, word, proxies = '127.0.0.1, ::1', gate = '', now = Date.now, limits = {}, log = console.error,
}) => {
  if (!is.text(word) || word.length < 16) throw new Error('The relay needs a word with at least 16 letters, so that only your mirrors use it.');
  if (gate && gate.length < 16) throw new Error('What the proxy adds has to have at least 16 letters.');
  const most = { ...LIMITS, ...limits };
  const store = openStore(file, now);
  const questions = createQuestions(now);
  const visitorOf = createVisitors(proxies);
  const counters = [most.visitor, most.session, most.phone, most.mirror, { most: 1, time: QUESTION_LASTS }].map((limit) => createCounter(limit, now));
  const [visitorMay, sessionMay, phoneMay, mirrorMay, questionMay] = counters;
  const sessions = new Map(); // -> address
  const waiting = new Map(); // address -> what ends the waiting question of this mirror
  const wake = (address) => waiting.get(address)?.();

  // -> what a phone of this mirror has signed, or null
  const fromPhone = (purpose, { body, signature }) => {
    const asked = read(body);
    const key = is.address(asked.to) && is.phone(asked.from) ? store.phoneKeyOf(asked.to, asked.from) : undefined;
    return isSigned(key, purpose, body, signature) ? asked : null;
  };

  const routes = {
    '/1/pair': ({ body }) => {
      const { to, slot, enc, ct } = read(body);
      if (![is.address(to), is.slot(slot), is.text(enc), is.text(ct)].every(Boolean) || !store.takeSlot(to, slot)) return REFUSED;
      if (store.letterCount(to) >= most.waiting) return TOO_MANY;
      store.keepLetter(to, { id: randomBytes(8).toString('hex'), kind: 'pair', until: now() + most.slot, body, signature: '' });
      wake(to);
      return [202, {}];
    },

    '/1/note': (question) => {
      const note = fromPhone('note', question);
      if (!note) return REFUSED;
      const { to, from, id, until } = note;
      if (!is.letter(id) || !is.time(until) || until <= now() || until > now() + most.longest) return [422, { error: 'time' }];
      if (store.hasLetter(to, id)) return [202, {}]; // the answer to the first try got lost
      if (!phoneMay.take(`${to} ${from}`) || !mirrorMay.take(to) || store.letterCount(to) >= most.waiting) return TOO_MANY;
      store.keepLetter(to, { id, kind: 'note', until, body: question.body, signature: question.signature });
      wake(to);
      return [202, {}];
    },

    '/1/status': (question) => {
      const asked = fromPhone('status', question);
      return asked ? [200, { signKey: store.signKeyOf(asked.to), receipts: store.receipts(asked.to, asked.from) }] : REFUSED;
    },

    '/1/hello': () => [200, { question: questions.ask() }],

    '/1/login': ({ body, signature }) => {
      const { signKey, sealKey, question, word: given } = read(body);
      if (![is.key(signKey), is.key(sealKey), is.text(question), is.text(given)].every(Boolean)) return REFUSED;
      if (!isSame(given, word) || !questions.isOurs(question) || !isSigned(signKey, 'login', body, signature) || !questionMay.take(question)) return REFUSED;
      const address = addressOf(signKey, sealKey);
      if (!store.signKeyOf(address) && store.mirrorCount() >= most.mirrors) return REFUSED;
      store.meet(address, signKey);
      for (const [old, whose] of sessions) if (whose === address) sessions.delete(old);
      const session = randomBytes(24).toString('base64url');
      sessions.set(session, address);
      return [200, { session }];
    },
  };

  // The same for a mirror that has logged in. Here `address` is its own.
  const mirrorRoutes = {
    '/1/phones': (address, { phones, slot, slotEnds }) => {
      const isList = Array.isArray(phones) && phones.length <= most.phones && phones.every((one) => Array.isArray(one) && is.phone(one[0]) && is.key(one[1]));
      if (!isList || !(slot === null || (is.slot(slot) && is.time(slotEnds)))) return UNREADABLE;
      store.setPhones(address, phones, slot, Math.min(slotEnds ?? 0, now() + most.slot));
      return [200, {}];
    },

    '/1/letters': async (address, { got, receipts, wait }, { response }) => {
      const isReceipt = (one) => [is.letter(one?.id), is.phone(one?.phone), is.time(one?.until), is.text(one?.body), is.signature(one?.signature)].every(Boolean)
        && Buffer.byteLength(one.body) <= 400 && one.until <= now() + most.longest;
      if (![got, receipts].every((list) => Array.isArray(list) && list.length <= 60) || !got.every(is.letter) || !receipts.every(isReceipt)) return UNREADABLE;
      store.see(address);
      store.settle(address, got, receipts);
      const letters = () => [200, { letters: store.letters(address, most.atOnce) }];
      const first = letters();
      const seconds = Math.min(most.wait, Number(wait) || 0);
      if (first[1].letters.length || seconds <= 0) return first;
      wake(address); // of two questions of one mirror only the last one waits
      await new Promise((resolve) => {
        const end = () => {
          clearTimeout(timer);
          if (waiting.get(address) === end) waiting.delete(address);
          resolve();
        };
        const timer = setTimeout(end, seconds * 1000);
        waiting.set(address, end);
        response.once('close', end);
      });
      return letters();
    },

    '/1/leave': (address, asked, { session }) => {
      store.leave(address);
      sessions.delete(session);
      wake(address);
      return [200, {}];
    },
  };

  const answerTo = async (path, request, response) => {
    const session = `${request.headers.authorization ?? ''}`.replace(/^Bearer /, '');
    const address = sessions.get(session);
    if (!(address ? sessionMay.take(address) : visitorMay.take(visitorOf(request)))) return TOO_MANY;
    let size = 0;
    const chunks = [];
    for await (const chunk of request) {
      size += chunk.length;
      if (size > (address ? most.mirrorBody : most.body)) return [413, { error: 'too_large' }];
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks).toString('utf8');
    if (Object.hasOwn(mirrorRoutes, path)) return address && store.signKeyOf(address) ? mirrorRoutes[path](address, read(body), { response, session }) : REFUSED;
    const { 'x-signature': signature = '' } = request.headers;
    return routes[path]({ body, signature: is.signature(signature) ? signature : 'A'.repeat(86) });
  };

  const cameThroughProxy = (request) => !gate || isSame(request.headers['x-mirrorial-gate'] ?? '', gate);
  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000, keepAliveTimeout: 100_000, maxHeaderSize: 8192 }, async (request, response) => {
    const path = request.url;
    let answer = [404, { error: 'nothing_here' }];
    if (request.method === 'POST' && cameThroughProxy(request) && (Object.hasOwn(routes, path) || Object.hasOwn(mirrorRoutes, path))) {
      try {
        answer = await answerTo(path, request, response);
      } catch (error) {
        if (request.destroyed && !request.complete) return; // it has left in the middle of the question
        log(`${path}: ${error.message}`); // never what was in it, and never from whom
        answer = [500, { error: 'failed' }];
      }
    }
    if (response.destroyed) return;
    const text = JSON.stringify(answer[1]);
    response.writeHead(answer[0], {
      'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(request.complete ? {} : { Connection: 'close' }),
    });
    response.end(text);
  });
  server.maxConnections = 4000;
  const sweep = () => {
    store.sweep();
    counters.forEach((counter) => counter.sweep());
    for (const [session, address] of sessions) if (!store.signKeyOf(address)) sessions.delete(session);
  };
  const sweeper = setInterval(sweep, MINUTE);
  sweeper.unref();

  return {
    //   -> the port
    listen: (port, host = '127.0.0.1') => new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => resolve(server.address().port));
    }),
    sweep,
    close: () => new Promise((resolve) => {
      clearInterval(sweeper);
      [...waiting.values()].forEach((end) => end());
      server.close(() => {
        store.close();
        resolve();
      });
      server.closeAllConnections();
    }),
  };
};
