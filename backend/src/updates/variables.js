// What systemd gives the backend, from its unit file and from what somebody has added with `systemctl edit`. The updater has a unit of its
// own, so what stands in its own environment can be something else. Nothing of this belongs into a log: one of them is the access token.

const { run } = require('./commands');
const { BACKEND } = require('./services');

const NAMES = ['MIRRORIAL_CONFIG_PATH', 'MIRRORIAL_DATA_DIR', 'MIRRORIAL_ACCESS_TOKEN', 'MIRRORIAL_TRUST_LOCAL', 'PORT'];
const UNPRINTABLE = '[unprintable]'; // an old systemctl says this for a value with a space

// systemctl writes a list like A=1 "B=with a space", with a \ before what would mean something to a shell.
const readList = (text) => [...text.matchAll(/"((?:[^"\\]|\\.)*)"|[^\s"]+/g)].map(([word, quoted]) => quoted?.replace(/\\(.)/g, '$1') ?? word);

//   -> { [name]: value or undefined } for NAMES, or null when systemctl does not say all of it: it is silent about what stands in an
//   EnvironmentFile. Without the place of config.json another version would look for it in its own folder, so that is null too
const readVariables = async () => {
  const { stdout } = await run('systemctl', ['show', BACKEND, '--property=Environment', '--property=EnvironmentFiles']);
  const lines = stdout.split('\n');
  if (lines.some((line) => /^EnvironmentFiles=./.test(line))) return null;
  const words = readList(lines.find((line) => line.startsWith('Environment='))?.slice('Environment='.length) ?? '');
  const all = new Map(words.map((word) => [word.split('=', 1)[0], word.slice(word.indexOf('=') + 1)]));
  if (all.has(UNPRINTABLE) || !all.get('MIRRORIAL_CONFIG_PATH')) return null;
  return Object.fromEntries(NAMES.map((name) => [name, all.get(name)]));
};

module.exports = { readVariables };
