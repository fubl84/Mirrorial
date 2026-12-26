// Days, times, lists and numbers in the language of the page.

const LOCALES = { en: 'en-GB', de: 'de-DE' };
const DAY_MS = 24 * 3600000;

// "2021-05-04" is a day and has no time zone.
const dateOf = (value) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00` : value);
const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

export const makeFormat = (language) => {
  const locale = LOCALES[language];
  const make = (options) => new Intl.DateTimeFormat(locale, options);
  const [clockFormat, dayFormat, shortFormat, weekday, fullFormat] = [
    make({ hour: '2-digit', minute: '2-digit' }), make({ day: 'numeric', month: 'long', year: 'numeric' }), make({ day: 'numeric', month: 'long' }), make({ weekday: 'long' }),
    make({ weekday: 'long', day: 'numeric', month: 'long' }),
  ];
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const list = new Intl.ListFormat(locale);
  const clock = (value) => clockFormat.format(dateOf(value));

  const languages = new Intl.DisplayNames(locale, { type: 'language' });

  return {
    locale,
    language,
    languageName: (other) => languages.of(other), // German
    clock, // 07:04
    day: (value) => dayFormat.format(dateOf(value)), // 4 May 2021
    dayOfYear: (value) => shortFormat.format(dateOf(value)), // 4 May
    dayOfWeek: (value) => fullFormat.format(dateOf(value)), // Tuesday 4 May
    inDays: (days) => relative.format(days, 'day'), // today, tomorrow, in 3 days
    number: (value) => new Intl.NumberFormat(locale).format(value),
    list: (names) => list.format(names), // Mia and Ben
    // "Today, 07:04", "Yesterday, 19:20", "Monday, 17:11", "4 May, 17:11"
    when: (value, now = new Date()) => {
      const date = dateOf(value);
      const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
      const day = (days === 0 || days === 1) ? relative.format(-days, 'day') : (days > 1 && days < 7 ? weekday : shortFormat).format(date);
      return `${capital(day)}, ${clock(date)}`;
    },
    // A label in the middle of a sentence. German keeps the capital letters of its nouns, "KI" and "AI" stay in both.
    inSentence: (label) => (language === 'en' && /^[A-Z][a-z ]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label),
  };
};
