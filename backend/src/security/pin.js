// The PIN that a family has chosen. It stands in for the access code wherever a person types it (security/accessCode.js). Only a slow
// hash of it is kept, in a file of its own. What a device keeps is never made from the PIN: six digits could be guessed from it.

const crypto = require('crypto');
const fs = require('fs');
const { promisify } = require('util');
const { createQueue } = require('../runtime/queue');
const { writeOwn } = require('../settings/files');
const { PublicError } = require('./errors');
const { checkNewPin } = require('./pinRules');
const { createPinTries } = require('./pinTries');

// Another way to make the hash gets another version. This one takes 32 MB for a moment. Linux gives a block of that size back at
// once. Of a smaller one every thread of Node keeps its own, and that was 64 MB more all day on a mirror that has 416.
const VERSION = 1;
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const HASH_BYTES = 32;
const scrypt = promisify(crypto.scrypt);
const hashOf = (pin, salt) => scrypt(pin, salt, HASH_BYTES, COST);

const cannotWrite = () => new PublicError('The mirror cannot write anything down. The disk may be full. The access code still works.', 503, 'cannot_write');

const createPin = ({ paths, readHousehold, clock }) => {
  const inTurn = createQueue(); // one hash after the other: many tries at once would fill the memory of a small mirror
  const tries = createPinTries({ file: paths.pinTries, inTurn, clock });

  // -> { salt, hash }, undefined when there is none, null when nobody can read it
  const read = async () => {
    try {
      const { version, salt, hash } = JSON.parse(await fs.promises.readFile(paths.pin, 'utf8'));
      return version === VERSION && /^[0-9a-f]{32}$/.test(salt) && /^[0-9a-f]{64}$/.test(hash) ? { salt, hash } : null;
    } catch (error) {
      return error.code === 'ENOENT' ? undefined : null;
    }
  };
  const isSame = async (pin, { salt, hash }) => crypto.timingSafeEqual(await hashOf(pin, Buffer.from(salt, 'hex')), Buffer.from(hash, 'hex'));

  return {
    // The wait of a locked PIN goes on from here.
    start: () => inTurn(async () => {
      const stored = await read();
      if (stored) await tries.start();
      if (stored === null) console.error('[security] The PIN cannot be read. The access code still works, and a new PIN can be chosen with it.');
    }),

    isSet: async () => Boolean(await read()),

    //   group  'home' for a device that is logged in, else 'strangers'
    // -> void, throws when it is not the right one
    check: (pin, group) => inTurn(async () => {
      const stored = await read();
      if (!stored) throw new PublicError('The mirror has no PIN. Use the access code.', 403, 'no_pin');
      await tries.start();
      const { waitSeconds } = tries.outlook(group);
      if (waitSeconds) throw new PublicError('Too many wrong tries. The access code still works.', 429, 'pin_locked', { waitSeconds });
      await tries.count(group).catch(() => { throw cannotWrite(); });
      if (!await isSame(pin, stored)) throw new PublicError('This is not the PIN.', 403, 'code_wrong', tries.outlook(group));
      await tries.clear(group);
    }),

    // Somebody has typed the access code.
    forgive: (group) => inTurn(() => tries.clear(group)),

    // Whoever calls this has checked the old PIN or the access code.
    set: async (typed) => {
      const { members } = await readHousehold();
      const pin = checkNewPin(typed, members.map(({ birthdate }) => birthdate));
      await inTurn(async () => {
        const salt = crypto.randomBytes(16);
        const hash = await hashOf(pin, salt);
        try {
          await tries.begin();
          await writeOwn([[paths.pin, `${JSON.stringify({ version: VERSION, salt: salt.toString('hex'), hash: hash.toString('hex') })}\n`]]);
        } catch (error) {
          throw cannotWrite();
        }
      });
    },
  };
};

module.exports = { createPin };
