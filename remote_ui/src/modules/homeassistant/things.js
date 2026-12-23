import { domainOf } from './tiles.js';

// The list of everything that Home Assistant knows, to find something in it.

const KINDS = {
  sensor: 'Sensors',
  light: 'Lights',
  switch: 'Switches',
  climate: 'Heating and cooling',
  binary_sensor: 'Detectors and contacts',
  cover: 'Blinds and garage doors',
  lock: 'Locks',
  fan: 'Fans',
  person: 'People',
  input_boolean: 'Own switches',
};
const kindLabel = (domain) => KINDS[domain] ?? domain.replaceAll('_', ' ').replace(/^./, (first) => first.toUpperCase());

// [{ id, label, count }], first those that suit a mirror
export const kindsOf = (things) => {
  const order = Object.keys(KINDS);
  const place = (domain) => (order.includes(domain) ? order.indexOf(domain) : order.length);
  return [...new Set(things.map(({ id }) => domainOf(id)))]
    .map((id) => ({ id, label: kindLabel(id), count: things.filter((thing) => domainOf(thing.id) === id).length }))
    .sort((a, b) => place(a.id) - place(b.id) || a.label.localeCompare(b.label));
};

// "kuche" finds "Küche"
const plain = (text) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

// The things in which every word is found, in the name, the id or the class. An empty kind stands for all.
export const findThings = (things, text, kind = '') => {
  const words = plain(text).split(/\s+/).filter(Boolean);
  return things.filter(({ id, name, deviceClass }) => {
    const all = plain(`${name} ${id} ${deviceClass ?? ''}`);
    return (!kind || domainOf(id) === kind) && words.every((word) => all.includes(word));
  });
};

const originOf = (url) => {
  try {
    return new URL(url.trim()).origin;
  } catch {
    return null;
  }
};

// Whether there is a token for this address: 'typed' on this page, 'stored' on the mirror, or 'missing'. The mirror sends a
// stored token only to the address that it was saved with (backend/src/security/haToken.js).
export const tokenState = (saved, { url, token }) => {
  if (token) return 'typed';
  return saved.tokenConfigured && originOf(url) !== null && originOf(url) === originOf(saved.url) ? 'stored' : 'missing';
};
