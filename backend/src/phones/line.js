// The line to the relay, from switching on until switching off. The mirror calls and nobody can call it, so nothing has to be opened in
// the router at home. It tells what is new here, then it asks for letters and waits for an answer. When something new happens meanwhile,
// it breaks off and begins again: each step can be done twice without harm.
//
// `state`:
//   connecting  it has just begun
//   clock       the mirror does not know the time, so it could not judge what is over
//   works       the relay has answered and knows everything that it has to know
//   silent      no answer, or none that can be understood
//   refused     the relay does not take this mirror, because its word is missing or wrong, or because it is full

const WAIT = 285; // seconds that the relay may wait with its answer, less than its own limit and that of a proxy
const LEAST_WAIT = 20;
const FIRST_PAUSE = 5000; // ms. It doubles each time
const LONGEST_PAUSE = 5 * 60_000;
const LOOK_AT_CLOCK = 5000;
const FAREWELL = 5000; // ms. Somebody looks at the page and waits
const TOO_QUICK = 1000; // a relay that says "nothing new" sooner than this would keep the mirror busy

const say = (change) => JSON.stringify(change);

//   relay, word  of the identity
//   keys         { address, signKey, sealKey, sign, sealer }
//   letterbox    takes the letters
//   getList      () => { phones: [[id, key]], slot, slotEnds }, what the relay has to know
//   onPair       (letter) => Promise, a phone asks to be let in
//   post, pause  as in post.js, and (ms, signal) => Promise
const createLine = ({
  relay, word, keys, letterbox, getList, onPair, isClockSure, post, pause, now = Date.now,
}) => {
  const end = new AbortController();
  let news = new AbortController(); // ends what is only waiting
  let state = 'connecting';
  let answered = null;
  let session = '';
  let isKnownThere = getList().phones.length > 0; // a phone can only have come over this relay
  let toldList = '';
  let toldStates = new Map(); // id of a note -> what the relay has heard of it
  let got = []; // the letters that it can delete
  let wait = WAIT;
  let cuts = 0;
  const listeners = new Set();
  const setState = (next) => {
    state = next;
    listeners.forEach((listener) => listener());
  };

  const refusal = () => Object.assign(new Error('The relay does not take this mirror.'), { isRefusal: true });
  const ask = async (path, question, options) => {
    const { status, json } = await post(relay, path, say(question), options);
    if (status === 403) {
      session = '';
      throw refusal();
    }
    if (status !== 200) throw new Error(`The relay answered ${status}.`);
    answered = now();
    return json;
  };

  const logIn = async (signal) => {
    const { question } = await ask('/1/hello', {}, { signal });
    const login = { signKey: keys.signKey, sealKey: keys.sealKey, question: `${question}`, word };
    session = `${(await ask('/1/login', login, { signature: await keys.sign('login', say(login)), signal })).session}`;
    isKnownThere = true;
    toldList = ''; // it may have lost everything
    toldStates = new Map();
  };

  const receiptsToTell = async () => {
    const { receiptOf } = await import('./letters.mjs');
    const open = letterbox.receipts().filter(({ id, state: is }) => toldStates.get(id) !== is);
    return Promise.all(open.map(async ({ phone, ...receipt }) => {
      const body = receiptOf({ to: keys.address, ...receipt });
      return { id: receipt.id, phone, until: receipt.until, body, signature: await keys.sign('receipt', body), state: receipt.state };
    }));
  };

  // -> whether there was something to tell
  const tell = async () => {
    const list = getList();
    const isListNew = say(list) !== toldList;
    if (isListNew) {
      await ask('/1/phones', list, { session, signal: end.signal });
      toldList = say(list);
    }
    const receipts = await receiptsToTell();
    const taken = [...got];
    if (!receipts.length && !taken.length) return isListNew;
    // Letters that are in this answer come again, because they are not taken yet.
    await ask('/1/letters', { got: taken, receipts: receipts.map(({ state: is, ...receipt }) => receipt), wait: 0 }, { session, signal: end.signal });
    receipts.forEach(({ id, state: is }) => toldStates.set(id, is));
    got = got.filter((id) => !taken.includes(id));
    return true;
  };

  // -> how many of the letters were refused, or -1 when at least one was good
  const take = async ({ letters }) => {
    if (!Array.isArray(letters)) throw new Error('The relay gave no list.');
    let refused = 0;
    let isAnyGood = false;
    for (const letter of letters.slice(0, 20)) {
      if (typeof letter?.id !== 'string' || typeof letter.body !== 'string') throw new Error('The relay gave something that is no letter.');
      const why = letter.kind === 'pair' ? await onPair(letter) : await letterbox.take(letter, keys);
      if (why) console.warn(`[phones] A letter was refused: ${why}.`);
      isAnyGood ||= !why;
      refused += why ? 1 : 0;
      got.push(letter.id);
    }
    return isAnyGood ? -1 : refused;
  };

  // Asks for letters and waits. A proxy that ends the waiting question twice shows how long it lets one wait.
  //   -> whether all is as it should be. false: the relay brought only what cannot be right
  const listen = async () => {
    const { signal } = news;
    const began = now();
    try {
      const answer = await ask('/1/letters', { got: [], receipts: [], wait }, { session, wait, signal: AbortSignal.any([end.signal, signal]) });
      cuts = 0;
      if (!answer.letters?.length && now() - began < TOO_QUICK) throw new Error('The relay does not wait.');
      return await take(answer) <= 0;
    } catch (error) {
      if (signal.aborted) return true;
      const seconds = (now() - began) / 1000;
      if (error.isRefusal || seconds < LEAST_WAIT || seconds >= wait) throw error;
      cuts += 1;
      if (cuts > 1) wait = Math.max(LEAST_WAIT, Math.floor(seconds * 0.8));
      return true;
    }
  };

  const run = async () => {
    let failures = 0;
    const pauseLonger = () => {
      failures += 1;
      return Math.min(LONGEST_PAUSE, FIRST_PAUSE * 2 ** (failures - 1)) * (0.8 + Math.random() * 0.2); // not all mirrors at the same moment
    };
    while (!end.signal.aborted) {
      if (news.signal.aborted) news = new AbortController();
      let time = 0;
      if (!isClockSure()) {
        setState('clock');
        time = LOOK_AT_CLOCK;
      } else {
        try {
          if (!session) await logIn(end.signal);
          while (await tell());
          setState('works');
          if (news.signal.aborted || await listen()) failures = 0;
          else time = pauseLonger();
        } catch (error) {
          if (end.signal.aborted) return;
          // Only at the login it means that the mirror is not taken. Later the relay has started again and knows no session.
          setState((error.isRefusal && (state === 'works' ? 'connecting' : 'refused')) || 'silent');
          time = pauseLonger();
        }
      }
      if (time) await pause(time, AbortSignal.any([end.signal, news.signal]));
    }
  };

  // Lets the relay delete all that it has about this mirror. It does so with a session only, and it can have forgotten that.
  //   -> whether nothing is there any more
  const leave = async () => {
    const signal = AbortSignal.timeout(FAREWELL);
    try {
      for (let tries = 0; ; tries += 1) {
        if (!session) await logIn(signal);
        try {
          await ask('/1/leave', {}, { session, signal });
          return true;
        } catch (error) {
          if (!error.isRefusal || tries) throw error;
        }
      }
    } catch {
      return !isKnownThere;
    }
  };

  const running = run();
  return {
    status: () => ({ state, answered }),
    // Something here is new, so the relay has to hear it now.
    look: () => news.abort(),
    // -> whether the relay knows the list as it is now, at most `ms` later
    knowsList: async (ms) => {
      const isKnown = () => state === 'works' && toldList === say(getList());
      const patience = AbortSignal.timeout(ms);
      while (!isKnown() && !patience.aborted) {
        await new Promise((resolve) => {
          const done = () => {
            listeners.delete(done);
            patience.removeEventListener('abort', done);
            resolve();
          };
          listeners.add(done);
          patience.addEventListener('abort', done);
        });
      }
      return isKnown();
    },
    //   isForGood  the relay has to forget this mirror
    //   -> whether it has. It forgets a silent one by itself, only later
    end: async ({ isForGood = false } = {}) => {
      end.abort();
      await running;
      return isForGood ? leave() : true;
    },
  };
};

module.exports = { createLine };
