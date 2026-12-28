// Loaded before the updater (node --require). It counts everything that changes something: a file, a folder, a link, a command. At
// number CUT_AT the power goes, and the updater with all that it has started is gone. What takes long also has a number for the middle
// of it, when half of the files are there and some of them are empty.
const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');

const CUT_AT = Number(process.env.CUT_AT);
const real = { ...fs.promises, execFile: promisify(childProcess.execFile) };
let count = 0;

const isTurn = () => { count += 1; return count === CUT_AT; };
const cut = () => { process.kill(-process.pid, 'SIGKILL'); };

const filesIn = (place) => {
  if (!fs.existsSync(place)) return [];
  return fs.lstatSync(place).isDirectory() ? fs.readdirSync(place).flatMap((name) => filesIn(path.join(place, name))) : [place];
};
const spoil = (place) => filesIn(place).forEach((file, index) => { if (index % 3 === 0) fs.rmSync(file); else if (index % 3 === 1) fs.truncateSync(file); });

const patch = (name, isCounted = () => true) => {
  fs.promises[name] = async (...args) => {
    if (isCounted(...args) && isTurn()) cut();
    return real[name](...args);
  };
};
['rename', 'mkdir', 'symlink', 'unlink'].forEach((name) => patch(name));
patch('open', (file, flags) => /[wa]/.test(flags ?? 'r'));
fs.promises.rm = async (place, options) => {
  if (fs.existsSync(place) && isTurn()) cut();
  if (options?.recursive && filesIn(place).length > 1 && isTurn()) { spoil(place); cut(); }
  return real.rm(place, options);
};

const isQuestion = (command, args) => command === 'systemctl' && args[0] === 'show';
const execFile = async (command, args, options) => {
  if (!isQuestion(command, args) && isTurn()) cut();
  if (['cp', 'tar'].includes(command) && isTurn()) {
    await real.execFile(command, args, options);
    spoil(command === 'cp' ? args.at(-1) : args[args.indexOf('-C') + 1]);
    cut();
  }
  return real.execFile(command, args, options);
};
childProcess.execFile = () => { throw new Error('Only the promised form is used here.'); };
childProcess.execFile[promisify.custom] = execFile;

process.on('exit', () => { if (process.env.COUNT_INTO) fs.writeFileSync(process.env.COUNT_INTO, `${count}`); });
