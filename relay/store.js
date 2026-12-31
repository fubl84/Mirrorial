import { DatabaseSync } from 'node:sqlite';

// What the relay keeps, in one SQLite file. No table has a word that a person has written, and none has a key that opens something:
//
//   mirrors   the address of a mirror, its public key for signatures, and until when one more phone may ask to be let in
//   phones    the public keys of the phones that this mirror has let in
//   letters   closed notes, until the mirror has them or their time is over
//   receipts  what the mirror has answered to each, signed by it, until the time of the note is over

const FORGET_MIRROR_AFTER = 90 * 24 * 3600_000; // ms without a word from it
const MOST_RECEIPTS = 400; // of one mirror. Its ten phones read 40 each
// Of 4 KB. 20 letters and 400 receipts of the greatest length take about 130 pages. So there is room for 200 mirrors that all have as
// much as they can, and a flood fills 130 MB and not the disk.
const MOST_PAGES = 200 * 160;

const TABLES = `
  CREATE TABLE IF NOT EXISTS mirrors (address TEXT PRIMARY KEY, sign_key TEXT NOT NULL, seen INTEGER NOT NULL, slot TEXT, slot_ends INTEGER) STRICT;
  CREATE TABLE IF NOT EXISTS phones (address TEXT NOT NULL, id TEXT NOT NULL, key TEXT NOT NULL, PRIMARY KEY (address, id)) STRICT;
  CREATE TABLE IF NOT EXISTS letters (address TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, until INTEGER NOT NULL, body TEXT NOT NULL, signature TEXT NOT NULL, PRIMARY KEY (address, id)) STRICT;
  CREATE TABLE IF NOT EXISTS receipts (address TEXT NOT NULL, id TEXT NOT NULL, phone TEXT NOT NULL, until INTEGER NOT NULL, body TEXT NOT NULL, signature TEXT NOT NULL, PRIMARY KEY (address, id)) STRICT;
`;
const OF_ADDRESS = ['mirrors', 'phones', 'letters', 'receipts'];

//   file  ':memory:' for a test
export const openStore = (file, now = Date.now) => {
  const db = new DatabaseSync(file);
  // What is deleted is written over, so that no closed note stays behind in the file.
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA secure_delete = ON; PRAGMA max_page_count = ${MOST_PAGES}; ${TABLES}`);
  const [one, all, run] = ['get', 'all', 'run'].map((how) => (sql) => {
    const statement = db.prepare(sql);
    return (...values) => statement[how](...values);
  });
  const together = (work) => {
    db.exec('BEGIN');
    try {
      work();
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };

  const meet = run('INSERT INTO mirrors (address, sign_key, seen) VALUES (?, ?, ?) ON CONFLICT (address) DO UPDATE SET seen = excluded.seen');
  const see = run('UPDATE mirrors SET seen = ? WHERE address = ?');
  const setSlot = run('UPDATE mirrors SET slot = ?, slot_ends = ? WHERE address = ?');
  const takeSlot = run('UPDATE mirrors SET slot = NULL, slot_ends = NULL WHERE address = ? AND slot = ? AND slot_ends > ?');
  const signKey = one('SELECT sign_key AS key FROM mirrors WHERE address = ?');
  const mirrorCount = one('SELECT count(*) AS count FROM mirrors');
  const silentMirrors = all('SELECT address FROM mirrors WHERE seen < ?');

  const forgetPhones = run('DELETE FROM phones WHERE address = ?');
  const addPhone = run('INSERT OR REPLACE INTO phones VALUES (?, ?, ?)');
  const phoneKey = one('SELECT key FROM phones WHERE address = ? AND id = ?');

  const putLetter = run('INSERT OR IGNORE INTO letters VALUES (?, ?, ?, ?, ?, ?)');
  const letter = one('SELECT 1 AS yes FROM letters WHERE address = ? AND id = ?');
  const letterCount = one('SELECT count(*) AS count FROM letters WHERE address = ?');
  const letters = all('SELECT id, kind, body, signature FROM letters WHERE address = ? AND until > ? ORDER BY rowid LIMIT ?');
  const deleteLetter = run('DELETE FROM letters WHERE address = ? AND id = ?');

  const putReceipt = run('INSERT OR REPLACE INTO receipts VALUES (?, ?, ?, ?, ?, ?)');
  const forgetOldReceipts = run('DELETE FROM receipts WHERE address = ?1 AND id NOT IN (SELECT id FROM receipts WHERE address = ?1 ORDER BY until DESC LIMIT ?2)');
  const receipts = all('SELECT body, signature FROM receipts WHERE address = ? AND phone = ? AND until > ? ORDER BY until DESC LIMIT 40');

  const leave = (address) => together(() => OF_ADDRESS.forEach((table) => db.prepare(`DELETE FROM ${table} WHERE address = ?`).run(address)));

  return {
    signKeyOf: (address) => signKey(address)?.key,
    mirrorCount: () => mirrorCount().count,
    meet: (address, key) => meet(address, key, now()),
    see: (address) => see(now(), address),
    leave,

    phoneKeyOf: (address, id) => phoneKey(address, id)?.key,
    //   phones  [[id, key]], all of them. One that is not in it is removed
    //   slot    of the one phone more that may ask to be let in, or null
    setPhones: (address, phones, slot, slotEnds) => together(() => {
      forgetPhones(address);
      phones.forEach(([id, key]) => addPhone(address, id, key));
      setSlot(slot, slot && slotEnds, address);
    }),
    // -> whether it was open. It is good for one phone.
    takeSlot: (address, slot) => takeSlot(address, slot, now()).changes === 1,

    hasLetter: (address, id) => Boolean(letter(address, id)),
    letterCount: (address) => letterCount(address).count,
    keepLetter: (address, {
      id, kind, until, body, signature,
    }) => putLetter(address, id, kind, until, body, signature),
    letters: (address, most) => letters(address, now(), most),
    // What the mirror has got, and what it has to say about it.
    settle: (address, got, answers) => together(() => {
      got.forEach((id) => deleteLetter(address, id));
      answers.forEach(({
        id, phone, until, body, signature,
      }) => putReceipt(address, id, phone, until, body, signature));
      if (answers.length) forgetOldReceipts(address, MOST_RECEIPTS);
    }),
    receipts: (address, phone) => receipts(address, phone, now()),

    sweep: () => {
      ['letters', 'receipts'].forEach((table) => db.prepare(`DELETE FROM ${table} WHERE until <= ?`).run(now()));
      silentMirrors(now() - FORGET_MIRROR_AFTER).forEach(({ address }) => leave(address));
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); // the file beside this one still has what was written lately
    },
    close: () => db.close(),
  };
};
