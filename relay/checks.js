import { createHash, createHmac, createPublicKey, randomBytes, timingSafeEqual, verify } from 'node:crypto';

// What the relay can check: who has signed something, and whether what it gets has the right form. The mirror and the phone have the
// other half of it in backend/src/phones/letters.mjs, and relay/test/way.test.js holds both together.

const SPKI = Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex'); // stands in front of a point of P-256
// The base point of the curve, a key that nobody can sign with. A wrong address then takes as long as a wrong signature.
const NOBODY = 'BGsX0fLhLEJH-Lzm5WOkQPJ3A32BLeszoPShOUXYmMKWT-NC4v4af5uO5-tKfA-eFivOM1drMV7Oy7ZAaDe_UfU';

const sha256 = (text) => createHash('sha256').update(text).digest();

export const isSigned = (key, purpose, body, signature) => {
  try {
    const publicKey = createPublicKey({ key: Buffer.concat([SPKI, Buffer.from(key ?? NOBODY, 'base64url')]), format: 'der', type: 'spki' });
    const isRight = verify('sha256', Buffer.from(`mirrorial 1 ${purpose}\n${body}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'));
    return isRight && key !== undefined;
  } catch {
    return false;
  }
};

// The address is made of both public keys of the mirror, so nobody can take the one of another mirror.
export const addressOf = (signKey, sealKey) => sha256(['address', signKey, sealKey].join('|')).subarray(0, 16).toString('base64url');

export const isSame = (one, other) => timingSafeEqual(sha256(one), sha256(other));

// A question that only a mirror with its key can answer. It carries its own time, so nothing is kept for it.
export const QUESTION_LASTS = 60_000; // ms
export const createQuestions = (now) => {
  const secret = randomBytes(32);
  const make = (time, noise) => `${time}.${noise}.${createHmac('sha256', secret).update(`${time}.${noise}`).digest('base64url')}`;
  return {
    ask: () => make(now(), randomBytes(12).toString('base64url')),
    isOurs: (question) => {
      const [time, noise] = question.split('.');
      return time <= now() && now() - time < QUESTION_LASTS && isSame(question, make(time, noise));
    },
  };
};

const fits = (pattern) => (value) => typeof value === 'string' && pattern.test(value);
export const is = {
  text: (value) => typeof value === 'string' && value.length <= 4096,
  time: (value) => Number.isSafeInteger(value) && value > 0,
  address: fits(/^[\w-]{22}$/),
  key: fits(/^[\w-]{87}$/),
  slot: fits(/^[\w-]{43}$/),
  phone: fits(/^[\w-]{16}$/),
  letter: fits(/^[0-9a-f]{16}$/),
  signature: fits(/^[\w-]{86}$/),
};
