// The backup file: all settings of a mirror in one file, which this mirror or a new one can load.
//
//   { format, version, madeAt, sections: { [section]: value }, secrets? }
//
// The normal file has no key, no password and no link of a calendar. Only the one that somebody asks for with the access code
// has `secrets`, each with the address it belongs to. The access code itself is in none of them, and neither is the sign-in at
// Google: signing in again gives a new one.

const { isObject } = require('../runtime/jsonStore');
const { PublicError } = require('../security/errors');
const { calendarOf, isSecret, recordOf } = require('./secrets');
const { NAMES, SECTIONS } = require('./sections');

const FORMAT = 'mirrorial-backup';

const pack = ({ values, secrets = null, version, now }) => ({
  format: FORMAT, version, madeAt: new Date(now).toISOString(), sections: values, ...(secrets && { secrets }),
});

const damaged = (problems) => Object.assign(new PublicError('The file is damaged. Nothing was changed.', 422, 'damaged'), { problems });

// Whether everything can be read. A value that is only odd was so on the mirror that made the file, and does not keep a family
// from its settings. What is missing was not there yet in that version, and gets the usual value.
const problemsIn = (sections) => NAMES.flatMap((name) => {
  const rule = SECTIONS[name];
  if (!isObject(sections[name])) return [{ path: `/${name}`, code: 'missing' }];
  const wrong = rule.problems(sections[name], '').filter(({ code }) => code === 'wrong_type');
  if (wrong.length) return wrong;
  // A thing without an id, or a place without its part, cannot be kept.
  const isLost = ({ path, code, value }) => code === 'no_such' || (value === '' && /\/(id|entityId|type)$/.test(path));
  return rule.problems(rule.read(sections[name]), '').filter(isLost);
}).map(({ path, code }) => ({ path, code }));

const secretsIn = (secrets, sources) => {
  const isWanted = (name) => calendarOf(name) === null || sources.some(({ id }) => id === calendarOf(name));
  const names = Object.keys(secrets).filter(isWanted);
  const unreadable = names.filter((name) => !isSecret(name, secrets[name]));
  if (unreadable.length) throw damaged(unreadable.map((name) => ({ path: `/secrets/${name}`, code: 'unreadable' })));
  return Object.fromEntries(names.map((name) => [name, recordOf(secrets[name])]));
};

const timeOf = (text) => (Number.isNaN(Date.parse(text)) ? null : new Date(text).toISOString());

// -> { madeAt, sections, secrets }, secrets is null for a file without keys. Throws when the file cannot be loaded.
const unpack = (file, version) => {
  if (!isObject(file) || file.format !== FORMAT || !Number.isInteger(file.version)) {
    throw new PublicError('This is not a backup file of a mirror.', 422, 'not_a_backup');
  }
  if (file.version > version) throw new PublicError('The file is from a newer version. Update the mirror first.', 422, 'newer_version');
  if (file.version < version || !isObject(file.sections)) throw damaged([]);
  const problems = problemsIn(file.sections);
  if (problems.length) throw damaged(problems);
  if (file.secrets !== undefined && !isObject(file.secrets)) throw damaged([{ path: '/secrets', code: 'wrong_type' }]);
  const { sources } = file.sections.calendars;
  return { madeAt: timeOf(file.madeAt), sections: file.sections, secrets: file.secrets ? secretsIn(file.secrets, sources) : null };
};

module.exports = { pack, unpack };
