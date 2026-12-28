// Loaded before the updater (node --require). It counts everything that changes something: a file, a folder, a link, a command. At
// number TROUBLE_AT comes the TROUBLE:
//   cut        the power goes, and the updater with all that it has started is gone. What takes long also has a number for the middle of
//              it, when half of the files are there and some of them are empty
//   once       this one thing fails, and the next one works again
//   full       from here on the card has no room for a file
//   readonly   from here on nothing can be written, as Linux does it with a card that has a fault
// The names of all steps are in the file STEPS_INTO at the end.
const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');

const TROUBLE_AT = Number(process.env.TROUBLE_AT);
const { TROUBLE } = process.env;
const real = { ...fs.promises, execFile: promisify(childProcess.execFile) };
let count = 0;

const steps = [];
const isTurn = (step = '') => { count += 1; steps.push(step); return count === TROUBLE_AT; };
const cut = () => { process.kill(-process.pid, 'SIGKILL'); };
const failure = (code, stderr = '') => Object.assign(new Error(`${code}, as the test wants it`), { code, stderr });
// `takes` is what it needs: 'room', or only a card that can be written, or '' for a command.
const passTurn = (takes, step) => {
  const isIt = isTurn(step);
  if (isIt && TROUBLE === 'cut') cut();
  if (isIt && TROUBLE === 'once') throw failure('EIO');
  if (!TROUBLE_AT || count < TROUBLE_AT) return;
  if (TROUBLE === 'full' && takes === 'room') throw failure('ENOSPC', 'No space left on device');
  if (TROUBLE === 'readonly' && takes) throw failure('EROFS', 'Read-only file system');
};

const filesIn = (place) => {
  if (!fs.existsSync(place)) return [];
  return fs.lstatSync(place).isDirectory() ? fs.readdirSync(place).flatMap((name) => filesIn(path.join(place, name))) : [place];
};
const spoil = (place) => filesIn(place).forEach((file, index) => { if (index % 3 === 0) fs.rmSync(file); else if (index % 3 === 1) fs.truncateSync(file); });

const patch = (name, takes, isCounted = () => true) => {
  fs.promises[name] = async (...args) => {
    if (isCounted(...args)) passTurn(takes, `${name} ${path.basename(args.at(name === 'rename' ? 1 : 0))}`);
    return real[name](...args);
  };
};
patch('mkdir', 'room');
patch('open', 'room', (file, flags) => /[wa]/.test(flags ?? 'r'));
['rename', 'symlink', 'unlink'].forEach((name) => patch(name, 'write')); // on most cards there is always room for these
fs.promises.rm = async (place, options) => {
  if (fs.lstatSync(place, { throwIfNoEntry: false })) passTurn('write', `rm ${path.basename(place)}`);
  if (options?.recursive && filesIn(place).length > 1 && isTurn() && TROUBLE === 'cut') { spoil(place); cut(); }
  return real.rm(place, options);
};

const isQuestion = (command, args) => command === 'systemctl' && args[0] === 'show';
const execFile = async (command, args = [], options = {}) => {
  const isCopy = ['cp', 'tar'].includes(command);
  if (!isQuestion(command, args)) passTurn(isCopy ? 'room' : '', [command, ...args].join(' '));
  if (isCopy && isTurn() && ['cut', 'once'].includes(TROUBLE)) {
    await real.execFile(command, args, options);
    spoil(command === 'cp' ? args.at(-1) : args[args.indexOf('-C') + 1]);
    if (TROUBLE === 'cut') cut();
    throw failure('ENOSPC', 'No space left on device');
  }
  return real.execFile(command, args, options);
};
childProcess.execFile = () => { throw new Error('Only the promised form is used here.'); };
childProcess.execFile[promisify.custom] = execFile;

// `node --test` starts every file in here, also this one.
process.on('exit', () => { if (process.env.STEPS_INTO) fs.writeFileSync(process.env.STEPS_INTO, JSON.stringify(steps)); });
