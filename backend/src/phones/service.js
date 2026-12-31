// The phones outside that may write on the mirror: switching it on, letting one in, removing one. What this file promises holds here at
// once, also when the relay does not hear of it: the mirror asks its own list and not the relay.
//
// Letting a phone in goes in two steps, `pairing`:
//   { step: 'open', secret, slot, ends, person, name, color }                 the code is on the page, for one phone
//   { step: 'asking', key, device, number, ends, person, name, color }        a phone has used it, and somebody has to compare the number
// It is kept in memory only. After a restart the code is worth nothing.

const { setTimeout: pauseFor } = require('node:timers/promises');
const { createWriters } = require('../notes/writers');
const { createQueue } = require('../runtime/queue');
const { PublicError } = require('../security/errors');
const { createIdentity } = require('./identity');
const { createLetterbox } = require('./letterbox');
const { createLine } = require('./line');
const { post: postOverHttp } = require('./post');
const { readServer } = require('./server');

const MOST_PHONES = 10;
const MOST_NAME = 24; // letters
const DEVICES = ['iphone', 'ipad', 'android', 'other'];
const MOST_NAME_IN_LINK = 64; // bytes, so that the link fits into a code
const RELAY_ANSWERS_IN = 12_000; // ms, while somebody looks at the page

const loadLetters = () => import('./letters.mjs'); // only when it is needed: a mirror without phones does not load the encryption
const pauseUntil = (ms, signal) => pauseFor(ms, undefined, { signal, ref: false }).catch(() => {});

const shortened = (name) => {
  const letters = [...name];
  while (Buffer.byteLength(letters.join('')) > MOST_NAME_IN_LINK) letters.pop();
  return letters.join('');
};

const createPhones = ({
  paths, notes, isClockSure, readHousehold, now = Date.now, post = postOverHttp, pause = pauseUntil,
}) => {
  const identity = createIdentity(paths.phones);
  const { memberOf } = createWriters({ readHousehold });
  const inTurn = createQueue();
  let pairing = null;
  let line = null;
  let isForgotten = true; // the relay that was given up last has deleted what it had

  const pairingNow = () => {
    if (pairing && pairing.ends <= now()) pairing = null;
    return pairing;
  };
  const getPhones = () => identity.get().phones;
  // A member who has moved out has no colour and no word about the name any more, so such a note comes without one.
  const writerOf = async ({ person, name, color }) => (person ? memberOf(person) : { id: null, name, color });
  const letterbox = createLetterbox({
    path: paths.phoneNotes, notes, writerOf, getPhones, onNews: () => line?.look(), now,
  });

  // ---- The line ----

  const listForRelay = () => {
    const open = pairingNow()?.step === 'open' ? pairing : null;
    return { phones: getPhones().map(({ id, key }) => [id, key]), slot: open?.slot ?? null, slotEnds: open?.ends ?? null };
  };
  const openKeys = async ({ sign: signer, seal }) => {
    const { addressOf, openSealer, sign } = await loadLetters();
    const { subtle } = globalThis.crypto;
    const privateKey = await subtle.importKey('pkcs8', Buffer.from(signer.private, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    return {
      address: await addressOf(signer.public, seal.public), signKey: signer.public, sealKey: seal.public, sign: (purpose, body) => sign(privateKey, purpose, body), sealer: await openSealer(seal),
    };
  };
  const makeKeys = async () => {
    const { makeSealer, makeSigner, publicKeyOf } = await loadLetters();
    const pair = await makeSigner(true);
    const exported = await globalThis.crypto.subtle.exportKey('pkcs8', pair.privateKey);
    return { sign: { private: Buffer.from(exported).toString('base64url'), public: await publicKeyOf(pair) }, seal: await makeSealer() };
  };

  const onPair = async (letter) => {
    const { INVITED, isSignedBy, numberOf, openPair, phoneIdOf } = await loadLetters();
    const invited = pairingNow();
    if (invited?.step !== 'open') return 'no code is open';
    const { keys } = identity.get();
    const { sealer, sealKey } = await openKeys(keys);
    let said = null;
    try {
      const asked = JSON.parse(letter.body);
      if (asked.slot === invited.slot) said = await openPair(sealer, asked, invited.secret);
    } catch { /* it is refused below */ }
    // It signs its own key, so a key that is none is found here and not with the first note.
    if (!said || typeof said.key !== 'string' || !/^[\w-]{87}$/.test(said.key) || !await isSignedBy(said.key, 'pair', invited.slot, said.signature)) return 'another code';
    if (pairing !== invited) return 'no code is open'; // somebody has closed it in the meantime
    const { person, name, color } = invited;
    pairing = {
      step: 'asking', id: await phoneIdOf(said.key), key: said.key, device: DEVICES.includes(said.device) ? said.device : 'other', number: await numberOf(sealKey, said.key, invited.secret), ends: now() + INVITED, person, name, color,
    };
    return '';
  };

  const hangUp = async (options) => {
    const old = line;
    line = null;
    if (old) isForgotten = await old.end(options);
  };
  const pickUp = async () => {
    const { isOn, relay, word, keys } = identity.get();
    if (!isOn || !keys || line) return;
    const opened = await openKeys(keys);
    await letterbox.compare().catch(() => {}); // what happened while nobody listened
    line = createLine({
      relay, word, keys: opened, letterbox, getList: listForRelay, onPair, isClockSure, post, pause, now,
    });
  };

  // ---- What the page asks for ----

  const show = async () => {
    const { isOn, relay, phones } = identity.get();
    const { members } = await readHousehold();
    const { state, answered } = line?.status() ?? { state: 'off', answered: null };
    const open = pairingNow();
    const iso = (time) => (time === null ? null : new Date(time).toISOString());
    return {
      isOn,
      relay,
      isForgotten,
      most: MOST_PHONES,
      connection: { state, answered: iso(answered) },
      phones: await Promise.all(phones.map(async ({ id, person, name, color, device, added }) => {
        const member = person && members.find((each) => each.id === person);
        return {
          id, name: member ? member.name : name, color: member ? (await memberOf(person)).color : color, hasMovedOut: Boolean(person) && !member, device, added, last: iso(letterbox.lastOf(id)),
        };
      })),
      pairing: open && { step: open.step, name: open.name, ends: iso(open.ends), ...(open.step === 'asking' && { number: open.number, device: open.device }) },
    };
  };
  const andShow = (work) => inTurn(async () => {
    await work();
    return show();
  });

  // Other keys are another mirror for everybody outside, so no phone of before can write to it, and none can even find it.
  const becomeAnother = async (more) => {
    const keys = await makeKeys();
    pairing = null;
    await identity.change({ ...more, keys, phones: [] });
    await letterbox.clear();
    await hangUp({ isForGood: true });
    await pickUp();
  };

  const writerFor = async ({ person = null, name = '' }) => {
    if (person !== null) {
      const place = await memberOf(person);
      if (!place) throw new PublicError('person has to be the id of somebody who lives here.', 400, 'no_such_person');
      const { members } = await readHousehold();
      return { person, name: members.find(({ id }) => id === person).name, color: place.color, sign: place.name };
    }
    const { lettersIn, tidy } = await import('../notes/text.mjs');
    const clean = typeof name === 'string' ? tidy(name) : '';
    if (!clean) throw new PublicError('A phone needs a name.', 400, 'missing');
    if (lettersIn(clean) > MOST_NAME) throw new PublicError(`A name has at most ${MOST_NAME} letters.`, 400, 'too_long');
    const { colorOf } = await import('../settings/people.mjs');
    const { members } = await readHousehold();
    return { person, name: clean, color: colorOf(members.length + getPhones().filter((phone) => !phone.person).length), sign: clean };
  };

  const openCode = async (who) => {
    const { isOn, relay, keys } = identity.get();
    if (!isOn || !line) throw new PublicError('Phones may not write from outside.', 409, 'is_off');
    if (line.status().state === 'refused') throw new PublicError('The server does not take this mirror, so no phone can be added.', 409, 'relay_refuses');
    if (getPhones().length >= MOST_PHONES) throw new PublicError(`There are ${MOST_PHONES} phones already.`, 409, 'too_many_phones', { most: MOST_PHONES });
    const { sign, ...writer } = await writerFor(who);
    const { INVITED, addressOf, linkOf, newSecret, slotOf } = await loadLetters();
    const secret = newSecret();
    const link = linkOf({
      relay, to: await addressOf(keys.sign.public, keys.seal.public), secret, sealKey: keys.seal.public, name: shortened(sign || writer.name.split(/\s+/)[0]), color: writer.color, isNamed: Boolean(sign),
    });
    pairing = { step: 'open', secret, slot: await slotOf(secret), ends: now() + INVITED, ...writer };
    return { invited: pairing, link };
  };

  return {
    // The mirror has started.
    start: () => { inTurn(pickUp).catch((error) => console.error('[phones] The line to the relay could not be opened:', error.message)); },
    show,

    setServer: (text) => andShow(async () => {
      const { relay, word } = readServer(text);
      const before = identity.get();
      if (relay !== before.relay || !before.keys) return becomeAnother({ relay, word });
      await identity.change({ word: word || before.word }); // the page never shows it, so it can be missing
      await hangUp();
      return pickUp();
    }),

    // Off means that the relay has nothing of this mirror any more. The list of phones stays here, and it hears it again when it goes on.
    switchTo: (isOn) => andShow(async () => {
      if (isOn && !identity.get().keys) throw new PublicError('Enter the address of the server first.', 409, 'no_server');
      if (!isOn) pairing = null;
      await identity.change({ isOn });
      if (!isOn) return hangUp({ isForGood: true });
      isForgotten = true;
      return pickUp();
    }),

    makeNewAddress: () => andShow(async () => {
      if (!identity.get().keys) throw new PublicError('Enter the address of the server first.', 409, 'no_server');
      return becomeAnother({});
    }),

    // Whoever calls this has checked the PIN.
    //   who  { person } or { name }
    //   -> what show() gives, and `link` for the code. The link is given out only here
    invite: async (who) => {
      const { invited, link } = await inTurn(() => openCode(who));
      const waited = line; // nobody waits for this with something else, for example with removing a phone
      waited.look();
      const isKnown = await waited.knowsList(RELAY_ANSWERS_IN);
      if (pairing !== invited) throw new PublicError('Somebody has asked for another code.', 409, 'code_replaced');
      if (!isKnown) {
        pairing = null;
        throw new PublicError('The server does not answer, so no phone can be added now.', 503, 'relay_silent');
      }
      return { ...await show(), link };
    },

    // Somebody has compared the numbers. It comes along, so that a tap never lets in another phone than the one that was on the page.
    letIn: (number) => andShow(async () => {
      const asking = pairingNow();
      if (asking?.step !== 'asking' || asking.number !== number) throw new PublicError('No phone with this number is asking.', 409, 'nobody_asks');
      const { id, key, person, name, color, device } = asking;
      pairing = null;
      await identity.change({ phones: [...getPhones().filter((phone) => phone.id !== id), { id, key, person, name, color, device, added: new Date(now()).toISOString() }] });
      line?.look();
    }),
    turnAway: () => andShow(async () => {
      pairing = null;
      line?.look();
    }),

    // One that is gone already is no error.
    remove: (id) => andShow(async () => {
      await identity.change({ phones: getPhones().filter((phone) => phone.id !== id) });
      line?.look();
    }),

    stop: () => inTurn(() => hangUp()),
  };
};

module.exports = { createPhones };
