// From which value on something in the air is told, and what it is called then. Below the first number of a row nothing is said.
//
// Pollen, in grains per cubic metre, the mean of the whole day. Below "moderate" only the most sensitive people notice them.
//   MeteoSwiss, "Threshold values for pollen load classes of allergenic pollen types", 10 January 2024
//   https://www.meteoswiss.admin.ch/dam/jcr:43b4f361-8bc1-4af7-a232-c126de0f2f80/Belastungsklassen-der-allergenen-Pollenarten_E.pdf
//   Olives do not grow there. Theirs are from the Spanish network REA, which has no class above "high" (more than 200), as in
//   "Informe polen 2004-2015" of the Basque government
//   https://www.euskadi.eus/contenidos/informacion/publicaciones_departamento/es_def/adjuntos/salud_publica/informe-polen-2004-2015.pdf
// UV index, a whole number. From 3 on the WHO wants the sun kept off the skin.
//   WHO, "Global solar UV index: a practical guide", 2002: 3 to 5 moderate, 6 and 7 high, 8 to 10 very high, 11 and more extreme
//   https://www.who.int/publications/i/item/9241590076
// Air, the European Air Quality Index as Open-Meteo gives it. From "poor" on it advises something to everybody, not only to those
// who are ill: https://www.eea.europa.eu/en/about/contact-us/faqs/what-do-the-air-quality-index-values-mean
//   60 to 80 poor, up to 100 very poor, above it extremely poor: https://open-meteo.com/en/docs/air-quality-api

const { getLocalDateKey } = require('../time/zone');

const HOUR = 3600000;

const POLLEN = {
  alder: { moderate: 11, high: 70, very_high: 250 },
  birch: { moderate: 11, high: 70, very_high: 300 },
  grass: { moderate: 20, high: 50, very_high: 150 },
  mugwort: { moderate: 6, high: 15, very_high: 50 },
  ragweed: { moderate: 6, high: 11, very_high: 40 },
  olive: { moderate: 51, high: 201 },
};
const UV = { moderate: 3, high: 6, very_high: 8, extreme: 11 };
const AIR = { poor: 60, very_poor: 80, extremely_poor: 101 };

const levelOf = (value, levels) => Object.entries(levels).filter(([, from]) => value >= from).at(-1)?.[0] ?? null;
const isHigh = ({ level }) => level !== 'moderate';

const known = (hours, what) => hours.filter((hour) => Number.isFinite(hour[what]));
const highest = (hours, what) => known(hours, what).reduce((most, hour) => (hour[what] > (most?.[what] ?? -Infinity) ? hour : most), null);

//   hours   [{ t, uv, air, alder, birch, ... }], t = start of the hour, null = nobody knows the value
//   zone    of the place
// -> { hasPollen, raised: [{ what, level, isHigh }] }, the high ones first. UV has its `value` and `at` too, when it is the highest
//    from now on. What is over for today is not told any more, but the pollen of a day count for the whole of it
const readDay = (hours, { now, zone }) => {
  const today = getLocalDateKey(now, zone);
  const day = hours.filter(({ t }) => getLocalDateKey(t, zone) === today);
  const ahead = day.filter(({ t }) => t + HOUR > now);
  const pollen = Object.entries(POLLEN).map(([what, levels]) => {
    const values = known(day, what).map((hour) => hour[what]);
    const mean = values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
    return { what, mean, level: mean === null ? null : levelOf(mean, levels) };
  });
  const sun = highest(ahead, 'uv');
  const uv = sun && Math.round(sun.uv);
  const air = highest(ahead, 'air');
  const all = [
    ...pollen.map(({ what, level }) => ({ what, level })),
    { what: 'uv', level: sun && levelOf(uv, UV), value: uv, at: sun?.t },
    { what: 'air', level: air && levelOf(air.air, AIR) },
  ].filter(({ level }) => level).map((each) => ({ ...each, isHigh: isHigh(each) }));
  return { hasPollen: pollen.some(({ mean }) => mean !== null), raised: [...all.filter(isHigh), ...all.filter((each) => !isHigh(each))] };
};

module.exports = { POLLEN: Object.keys(POLLEN), readDay };
