// The backup file on this device: saving it, reading it, and what the keys in it are for.

import { MirrorError } from '../../app/api.js';
import { problemOf } from '../../app/problem.js';

const MOST_BYTES = 2 * 1024 * 1024; // more the mirror does not take

const two = (number) => String(number).padStart(2, '0');
// As the mirror calls it, with the day of this device. The name says when keys are in it.
export const nameOfFile = ({ madeAt, secrets }) => {
  const date = new Date(madeAt);
  return `mirrorial-${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}${secrets ? '-with-keys' : ''}.json`;
};

// -> { name, url }. The address has to be given back with URL.revokeObjectURL()
export const offerFile = (file) => {
  const name = nameOfFile(file);
  const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  return { name, url };
};

const refuse = (code) => { throw new MirrorError(422, { code }); };
//   upload  of an input for files
export const readFile = async (upload) => {
  if (upload.size > MOST_BYTES) refuse('too_large');
  try {
    return JSON.parse(await upload.text());
  } catch {
    return refuse('not_a_backup');
  }
};

export const isAboutCode = (error) => ['code_wrong', 'too_many_tries'].includes(error?.code);
// After too many wrong codes the usual "Wait a minute" is not true.
export const reasonOf = (error, { codes }) => (error.code === 'too_many_tries' ? codes.too_many_tries : problemOf(error, codes));

const hostOf = (link) => {
  try { return new URL(link).host; } catch { return ''; }
};
// The keys of a file that the mirror does not have in the same way.
//   found   { name: 'new' | 'replaced' | 'same' }, as the mirror compares them
//   stored  what the mirror has: { name: false | { host, user } }
//   -> [{ name, how, text, address, before }]. `before` is the address that it has now, when it is another one. A link of a
//      calendar is a key too, so only its host is shown
export const keysIn = ({ secrets = {}, sections }, found, stored, { connections, system }) => Object.entries(found).filter(([, how]) => how !== 'same').map(([name, how]) => {
  const calendar = name.startsWith('calendar.') && name.slice('calendar.'.length);
  const link = secrets[name]?.address ?? '';
  const address = calendar ? hostOf(link) : link;
  const host = stored[name]?.host ?? '';
  const about = { name, how, address, before: host === address ? '' : host };
  if (!calendar) return { ...about, text: connections.secrets[name] ?? name };
  const source = sections.calendars.sources.find(({ id }) => id === calendar);
  return { ...about, text: source?.name ? system.backup.open.link(source.name) : connections.secrets.calendar };
});

// Calendars of the file that get the link of a calendar with another name. That is right when somebody has only renamed it, and
// wrong when the file is from another mirror, because every mirror counts its calendars from 1.
//   -> [{ name, before }]
export const linksTaken = ({ secrets = {}, sections }, saved, stored) => sections.calendars.sources.flatMap(({ id, name }) => {
  const before = saved.sources.find((source) => source.id === id)?.name;
  const key = `calendar.${id}`;
  return stored[key] && !secrets[key] && name && before && before !== name ? [{ name, before }] : [];
});
