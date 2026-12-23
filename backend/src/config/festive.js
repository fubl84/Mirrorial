// The festive days, as `config.festive`:
//   { christmas: { enabled, from: "12-23", to: "12-27" }, birthday: { enabled }, tryOut?: { mode, until } }
// Both are on unless somebody switched them off. A range may go over New Year. The display reads this from config.json
// and decides itself what day it is (display_app/lib/festive/season.dart).

const { isObject } = require('../runtime/jsonStore');

const FIRST_DAY = '12-23';
const LAST_DAY = '12-27';
const TRY_OUT_MS = 2 * 60 * 1000;
const TRY_OUT_MODES = ['christmas'];

// A day of any year, 29 February too.
const isDay = (value) => {
  if (typeof value !== 'string' || !/^\d\d-\d\d$/.test(value)) return false;
  const [month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(2024, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

const isTryOut = (tryOut) => isObject(tryOut) && TRY_OUT_MODES.includes(tryOut.mode)
  && typeof tryOut.until === 'string' && !Number.isNaN(Date.parse(tryOut.until));

const normalizeFestive = (raw) => {
  const { christmas, birthday, tryOut } = isObject(raw) ? raw : {};
  // One wrong day makes both the usual ones: half a range could be on for most of the year.
  const areDays = isDay(christmas?.from) && isDay(christmas?.to);
  return {
    christmas: {
      enabled: christmas?.enabled !== false,
      from: areDays ? christmas.from : FIRST_DAY,
      to: areDays ? christmas.to : LAST_DAY,
    },
    birthday: { enabled: birthday?.enabled !== false },
    ...(isTryOut(tryOut) ? { tryOut: { mode: tryOut.mode, until: tryOut.until } } : {}),
  };
};

// Shows a mode on the mirror for two minutes. The display ends it by itself, so nobody has to take it out of the file.
const withTryOut = (config, mode, now) => ({
  ...config, festive: { ...config.festive, tryOut: { mode, until: new Date(now + TRY_OUT_MS).toISOString() } },
});

module.exports = { TRY_OUT_MODES, normalizeFestive, withTryOut };
