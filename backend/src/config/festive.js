// The festive days, as `config.festive`:
//   { christmas: { enabled, from: "12-23", to: "12-27", look: "village" }, birthday: { enabled }, animations,
//     tryOut?: { mode, look?, animations, until } }
// Both are on unless somebody switched them off. A range may go over New Year. The animations are off unless somebody switched them
// on: they can hang the graphics chip of a Raspberry Pi Zero 2 W. The display reads this from config.json
// and decides itself what day it is (display_app/lib/festive/season.dart and birthday/birthdays.dart).

const { isObject } = require('../runtime/jsonStore');

const FIRST_DAY = '12-23';
const LAST_DAY = '12-27';
const TRY_OUT_MS = 2 * 60 * 1000;
// "christmas_eve" is the moment of 24 December at 18:00, "birthday_before" the three days before a birthday.
const WITH_LOOK = ['christmas', 'christmas_eve'];
const TRY_OUT_MODES = [...WITH_LOOK, 'birthday_before', 'birthday'];
const LOOKS = ['village', 'paper'];

// A day of any year, 29 February too.
const isDay = (value) => {
  if (typeof value !== 'string' || !/^\d\d-\d\d$/.test(value)) return false;
  const [month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(2024, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

const lookOf = (value) => (LOOKS.includes(value) ? value : LOOKS[0]);

const isTryOut = (tryOut) => isObject(tryOut) && TRY_OUT_MODES.includes(tryOut.mode)
  && typeof tryOut.until === 'string' && !Number.isNaN(Date.parse(tryOut.until));

const tryOutOf = ({ mode, look, animations, until }) => ({ mode, ...(WITH_LOOK.includes(mode) ? { look: lookOf(look) } : {}), animations: animations === true, until });

const normalizeFestive = (raw) => {
  const { christmas, birthday, animations, tryOut } = isObject(raw) ? raw : {};
  // One wrong day makes both the usual ones: half a range could be on for most of the year.
  const areDays = isDay(christmas?.from) && isDay(christmas?.to);
  return {
    christmas: {
      enabled: christmas?.enabled !== false,
      from: areDays ? christmas.from : FIRST_DAY,
      to: areDays ? christmas.to : LAST_DAY,
      look: lookOf(christmas?.look),
    },
    birthday: { enabled: birthday?.enabled !== false },
    animations: animations === true,
    ...(isTryOut(tryOut) ? { tryOut: tryOutOf(tryOut) } : {}),
  };
};

// Shows a mode on the mirror for two minutes, in any look and with or without animations, also as it is not saved. The display ends it by itself, so
// nobody has to take it out of the file.
const withTryOut = (config, { mode, look = config.festive.christmas.look, animations = config.festive.animations }, now) => ({
  ...config, festive: { ...config.festive, tryOut: tryOutOf({ mode, look, animations, until: new Date(now + TRY_OUT_MS).toISOString() }) },
});

module.exports = { LOOKS, TRY_OUT_MODES, normalizeFestive, withTryOut };
