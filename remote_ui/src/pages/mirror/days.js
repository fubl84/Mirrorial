// Days of any year, as "12-23".

export const partsOfDay = (value) => value.split('-').map(Number);
const two = (number) => `${number}`.padStart(2, '0');
const LENGTHS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const daysIn = (month) => LENGTHS[month - 1];
// There is no way to get a day that does not exist.
export const dayOf = (month, day) => `${two(month)}-${two(Math.min(day, daysIn(month)))}`;

// Days from the first to the last one, also over New Year.
export const hasDay = ({ from, to }, day) => (from <= to ? from <= day && day <= to : from <= day || day <= to);

export const monthsIn = (locale) => Array.from({ length: 12 }, (_, month) => new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(2024, month, 1)));
const inWords = (value, locale) => {
  const [month, day] = partsOfDay(value);
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(new Date(2024, month - 1, day));
};
// "from 23 to 27 December"
export const rangeText = ({ from, to }, texts, locale) => {
  const [[month, day], [lastMonth]] = [from, to].map(partsOfDay);
  return texts.range(month === lastMonth && from <= to ? texts.dayAlone(day) : inWords(from, locale), inWords(to, locale));
};

// "Christmas from 23 to 27 December, birthdays"
//   festive  the settings, texts of the page under `celebrations`
export const celebrationsText = ({ christmas, birthday }, texts, locale) => {
  const { short } = texts;
  const what = [
    ...(christmas.enabled ? [short.christmas(rangeText(christmas, texts, locale))] : []),
    ...(birthday.enabled ? [christmas.enabled ? short.birthdays : short.birthdaysAlone] : []),
  ];
  return what.join(', ') || short.none;
};
