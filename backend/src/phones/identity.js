// Who the mirror is for the phones outside, and which of them it has let in: { isOn, relay, word, keys, phones }, in a file of its own.
// It is in no backup file and in no earlier settings, or an old one would let a phone in that somebody has removed. A mirror that is set
// up again starts without phones.
//
//   isOn    phones may write from outside. While it is off, nothing is asked anywhere
//   relay   "https://notes.example.org", or '' as long as nobody has entered one
//   word    what this relay wants to hear before it takes a mirror
//   keys    { sign, seal }, each { private, public }. null until there is a relay
//   phones  [{ id, key, person, name, color, device, added }]
//             person  the id of the member of the household whose phone it is, or null for somebody else
//             name, color  for somebody else, and for the list when that member has moved out
//             device  'iphone', 'ipad', 'android' or 'other', as the phone says it

const { createJsonStore, isObject } = require('../runtime/jsonStore');

const NOTHING = { isOn: false, relay: '', word: '', keys: null, phones: [] };
const isPair = (pair) => isObject(pair) && typeof pair.private === 'string' && typeof pair.public === 'string';
const isPhone = (phone) => isObject(phone) && ['id', 'key', 'name', 'color', 'device', 'added'].every((name) => typeof phone[name] === 'string');

//   -> { get, change }. A change is on the disk before anybody goes by it, so a removed phone stays removed
const createIdentity = (path) => {
  const file = createJsonStore(path);
  let state = null;
  const get = () => {
    if (state) return state;
    const stored = file.read() ?? {};
    const keys = isPair(stored.keys?.sign) && isPair(stored.keys?.seal) ? stored.keys : null;
    // Without its keys it is another mirror, and no phone of before can write to that.
    state = keys && typeof stored.relay === 'string' && Array.isArray(stored.phones)
      ? { isOn: stored.isOn === true, relay: stored.relay, word: `${stored.word ?? ''}`, keys, phones: stored.phones.filter(isPhone) }
      : NOTHING;
    return state;
  };
  return {
    get,
    change: async (more) => {
      const next = { ...get(), ...more };
      await file.write(next);
      state = next;
      return state;
    },
  };
};

module.exports = { createIdentity };
