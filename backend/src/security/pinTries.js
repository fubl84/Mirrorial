// How often in a row somebody has typed a wrong PIN, and how long the next try has to wait. It is on the disk, so a restart gives
// no new tries. Devices that are logged in and everybody else are counted apart: a stranger in the Wi-Fi cannot lock the family out.
//
// The file has two places, and a record always goes to the place of the older one. A power cut in the middle of writing leaves the
// other one, and a full disk does not matter, because the room is taken already.
//
// The clock of a mirror is wrong after a power cut and jumps later. So the wait is the time that the backend has been running, and
// what is left of it is written down every minute.

const crypto = require('crypto');
const fs = require('fs');
const { writeOwn } = require('../settings/files');

const GROUPS = ['home', 'strangers'];
const FREE_TRIES = 5;
const MINUTE = 60 * 1000;
const WAITS = [15, 30, 60, 120, 240, 480, 1440].map((minutes) => minutes * MINUTE);
const waitAfter = (wrong) => (wrong < FREE_TRIES ? 0 : WAITS[Math.min(wrong - FREE_TRIES, WAITS.length - 1)]);

const PLACE = 4096; // a block of the disk of its own for each of the two
const sumOf = (text) => crypto.createHash('sha256').update(text).digest('hex');
const pack = (record) => {
  const text = JSON.stringify(record); // has no space in it
  return Buffer.from(`${sumOf(text)} ${text}`.padEnd(PLACE));
};
// -> the record, or null when it is damaged
const unpack = (bytes) => {
  const [sum, text = ''] = bytes.toString().trimEnd().split(' ');
  return sum === sumOf(text) ? JSON.parse(text) : null;
};

//   inTurn  the queue in which everything here is called
//   clock   milliseconds that only go forward
const createPinTries = ({ file, inTurn, clock = () => performance.now() }) => {
  // { home: { wrong, until }, strangers: { wrong, until } }, `until` by `clock`. null = not read yet
  let groups = null;
  let turn = 0; // of the last record
  let timer = null;

  const after = (wrong) => ({ wrong, until: clock() + waitAfter(wrong) });
  const both = (group) => Object.fromEntries(GROUPS.map((name) => [name, group]));
  const waitOf = (name) => Math.max(0, groups[name].until - clock());

  // -> the newest record, or null
  const read = async () => {
    const bytes = await fs.promises.readFile(file).catch(() => Buffer.alloc(0));
    const records = [0, PLACE].map((start) => unpack(bytes.subarray(start, start + PLACE))).filter(Boolean);
    return records.sort((one, other) => other.turn - one.turn)[0] ?? null;
  };

  const recordOf = (next) => pack({
    turn: turn + 1,
    ...Object.fromEntries(GROUPS.map((name) => [name, { wrong: next[name].wrong, left: Math.max(0, next[name].until - clock()) }])),
  });
  // Both throw when it is not on the disk.
  const create = async (next) => {
    const record = recordOf(next);
    await writeOwn([[file, Buffer.concat([record, record])]]);
    turn += 1;
  };
  const store = async (next) => {
    const handle = await fs.promises.open(file, 'r+').catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (!handle) return create(next);
    try {
      const { bytesWritten } = await handle.write(recordOf(next), 0, PLACE, ((turn + 1) % 2) * PLACE);
      if (bytesWritten < PLACE) throw new Error('There is no room for the count.');
      await handle.sync();
      turn += 1;
    } finally {
      await handle.close();
    }
    return undefined;
  };

  const keepProgress = () => {
    clearTimeout(timer);
    if (!GROUPS.some(waitOf)) return;
    timer = setTimeout(() => inTurn(() => store(groups)).catch(() => {}).finally(keepProgress), MINUTE);
    timer.unref();
  };
  const take = (next) => {
    groups = next;
    keepProgress();
  };

  return {
    // The wait goes on from here, so it has to be called as soon as there is a PIN. Without a file that can be read the tries count
    // as used up: nobody gets new ones by damaging it, and after one wait the family goes on.
    start: async () => {
      if (groups) return;
      const record = await read();
      if (record) {
        turn = record.turn;
        take(Object.fromEntries(GROUPS.map((name) => [name, { wrong: record[name].wrong, until: clock() + record[name].left }])));
        return;
      }
      take(both(after(FREE_TRIES)));
      await create(groups).catch(() => {});
    },

    //   -> { triesLeft, waitSeconds? }
    outlook: (name) => ({
      triesLeft: Math.max(0, FREE_TRIES - groups[name].wrong),
      ...(waitOf(name) ? { waitSeconds: Math.ceil(waitOf(name) / 1000) } : {}),
    }),

    // Before a PIN is checked, so that a power cut gives no try back. Throws when it cannot be written down.
    count: async (name) => {
      const next = { ...groups, [name]: after(groups[name].wrong + 1) };
      await store(next);
      take(next);
    },

    // Somebody knew it. When the disk does not take that, it counts until the next restart.
    clear: async (name) => {
      if (!groups?.[name].wrong) return;
      take({ ...groups, [name]: after(0) });
      await store(groups).catch(() => {});
    },

    // For a new PIN. Throws when there is no room for the count.
    begin: async () => {
      const next = both(after(0));
      await create(next);
      take(next);
    },
  };
};

module.exports = { createPinTries };
