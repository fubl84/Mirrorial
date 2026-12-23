import { domainOf } from './tiles.js';

// The list of everything that Home Assistant knows, to find something in it.

// The kinds that suit a mirror, in this order. All others stand behind them.
const KINDS = ['sensor', 'light', 'switch', 'climate', 'binary_sensor', 'cover', 'lock', 'fan', 'person', 'input_boolean'];
const plainLabel = (domain) => domain.replaceAll('_', ' ').replace(/^./, (first) => first.toUpperCase());

//   labels  { domain: its name in the language of the page }
//   -> [{ id, label, count }]
export const kindsOf = (things, labels) => {
  const place = (domain) => (KINDS.includes(domain) ? KINDS.indexOf(domain) : KINDS.length);
  return [...new Set(things.map(({ id }) => domainOf(id)))]
    .map((id) => ({ id, label: labels[id] ?? plainLabel(id), count: things.filter((thing) => domainOf(thing.id) === id).length }))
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
