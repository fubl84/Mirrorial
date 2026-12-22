// Tries a language model on invented calendar entries, with your own key. The server does not need this.
//
//   node backend/scripts/briefTrial.js --read  --provider anthropic --model claude-haiku-5-5 --key-file ~/anthropic.key
//   node backend/scripts/briefTrial.js --words --provider openai    --model gpt-6-luna       --key-file ~/openai.key
//
//   --read       how well it reads entries whose right answer is known: 70 entries, 3 times, 13 questions
//   --words      whether it writes better than the software. Writes a page on which a person compares both without knowing
//                which is which, and a file with the key to it. About 70 questions
//   --provider   anthropic, openai, google or custom
//   --base-url   the address of a custom server, for example http://127.0.0.1:11434/v1
//   --key-file   a file with nothing but the key. Or put the key into the environment as BRIEF_TRIAL_KEY
//   --out        folder for the files of --words. Without it: brief-trial in the current folder
//   --dry-run    a made-up model that makes mistakes on purpose. Needs no key and no network

const fs = require('fs');
const path = require('path');
const { parseArgs } = require('util');

const { fakeHttp } = require('./trial/fakeModel');
const { createModel } = require('./trial/model');
const { pageOf } = require('./trial/page');
const { printReading, readTrial, summarize } = require('./trial/read');
const { NEEDED_PAIRS, NEEDED_SHARE, printWords, wordsTrial } = require('./trial/words');

const MODELS = { anthropic: 'claude-haiku-5-5', openai: 'gpt-6-luna', google: 'gemini-3.5-flash-lite' };
const KEY_VARIABLE = 'BRIEF_TRIAL_KEY';

const say = (text) => console.log(text);
const usage = (problem) => new Error(`${problem}\nHow to use it is at the top of ${__filename}`);

const readOptions = (args) => {
  let values;
  try {
    const flag = { type: 'boolean', default: false };
    const text = { type: 'string' };
    ({ values } = parseArgs({ args, options: { read: flag, words: flag, 'dry-run': flag, provider: text, model: text, 'base-url': text, 'key-file': text, out: text } }));
  } catch (error) {
    // The message of Node repeats what was typed, and that may be a key.
    throw usage('There is an option that this script does not know. A key is never given as an option, only as a file or in the environment.');
  }
  if (!values.read && !values.words) throw usage('Choose --read, --words, or both.');
  const provider = values.provider ?? (values['dry-run'] ? 'anthropic' : '');
  if (![...Object.keys(MODELS), 'custom'].includes(provider)) throw usage('--provider is anthropic, openai, google or custom.');
  const model = values.model ?? MODELS[provider];
  if (!model) throw usage('A custom server needs --model.');
  if (provider === 'custom' && !values['base-url'] && !values['dry-run']) throw usage('A custom server needs --base-url.');
  return { ...values, provider, model, baseUrl: values['base-url'] ?? '', dryRun: values['dry-run'], out: path.resolve(values.out ?? 'brief-trial') };
};

const readKey = ({ 'key-file': file, provider, dryRun }) => {
  if (dryRun) return 'no-key';
  let key = process.env[KEY_VARIABLE] ?? '';
  if (file) {
    try {
      key = fs.readFileSync(file, 'utf8');
    } catch (error) {
      throw new Error(`The key file cannot be read (${error.code}).`);
    }
  }
  key = key.trim();
  if (/\s/.test(key)) throw new Error('The key must stand alone, without a name or a second line.');
  if (!key && provider !== 'custom') throw usage(`There is no key. Give --key-file or ${KEY_VARIABLE}.`);
  return key;
};

const main = async () => {
  const { provider, model: name, baseUrl, dryRun, out, ...values } = readOptions(process.argv.slice(2));
  const apiKey = readKey({ ...values, provider, dryRun });
  const createdAt = new Date().toISOString();
  const newModel = () => createModel({ provider, model: name, baseUrl, apiKey, ...(dryRun && { http: fakeHttp(provider) }) });
  say(`${name} (${provider})${dryRun ? '. DRY RUN: a made-up model with mistakes on purpose. The numbers say nothing about a real one' : ''}`);

  const warnIf = (isStopped) => {
    if (!isStopped) return;
    say('\nSTOPPED EARLY, because the provider did not answer any more. What came until then is above.');
    process.exitCode = 1;
  };

  if (values.read) {
    say('\nReading');
    const result = await readTrial({ model: newModel(), say });
    printReading(summarize(result), say);
    warnIf(result.isStopped);
  }
  if (values.words) {
    say('\nWords');
    const result = await wordsTrial({ model: newModel(), say });
    printWords(result, say);
    warnIf(result.join.isStopped || result.write.isStopped);
    const title = `${name}${dryRun ? ' (dry run)' : ''}`;
    const write = (file, content) => {
      fs.writeFileSync(path.join(out, file), content);
      return path.join(out, file);
    };
    fs.mkdirSync(out, { recursive: true });
    const stem = `words-${name.replace(/[^\w.-]+/g, '-')}`;
    const page = write(`${stem}.html`, pageOf({ id: `brief-trial ${title} ${createdAt}`, model: title, pairs: result.pairs, neededPairs: NEEDED_PAIRS, neededShare: NEEDED_SHARE }));
    const key = write(`${stem}.json`, `${JSON.stringify({ model: title, provider, createdAt, ...result }, null, 2)}\n`);
    say(`\nTo compare, open this page on a phone or a computer: ${page}\nWhich text is from the model, and every difference:     ${key}`);
  }
};

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
