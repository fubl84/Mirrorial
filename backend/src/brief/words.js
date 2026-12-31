// Every text of the card. Titles are the user's own words and stay as they are.

const { dayKeyDiff } = require('../time/zone');

// "Geschenk für Karl und Eva sowie Wein": a second "und" would make Wein one of the people.
const listWith = (and, asWellAs) => (items) => (items.length > 1
  ? `${items.slice(0, -1).join(', ')}${/ (?:und|and) /.test(items.at(-2)) ? asWellAs : and}${items.at(-1)}`
  : items.join());
const LIST = { de: listWith(' und ', ' sowie '), en: listWith(' and ', ' as well as ') };
// "noten" begins a sentence. "iPad" stays as it is.
const asBeginning = (text) => text.replace(/^\p{Ll}(?!\p{Lu})/u, (letter) => letter.toUpperCase());

// Times are 'HH:MM', hours are numbers.
const WORDS = {
  de: {
    list: LIST.de,
    today: 'heute',
    tomorrow: 'morgen',
    yesterday: 'gestern',
    now: { day: 'Jetzt', time: '' },
    tonight: { day: 'Heute', time: 'Abend' },
    byMode: { public_transport: ' mit Bus und Bahn', walk: ' zu Fuß' },
    leave: (time, { exact, mode = '', minutes = null }) => `Los ${exact ? 'um' : 'gegen'} ${time}${mode}${minutes === null ? '' : `, in ${minutes} Min.`}`,
    leaveNow: 'Jetzt los',
    meet: (time) => `Treffen um ${time}`,
    connection: (line, time) => `${line} um ${time}`,
    clash: (what, from, to) => `Überschneidet sich mit ${what}, ${from} bis ${to}`,
    whoTakesOver: 'Wer übernimmt?',
    whoGoesAlong: 'Wer geht mit?',
    busyUntil: (name, what, time) => `${name}: ${what} bis ${time}`,
    isIn: (name, place) => `${name} ist in ${place}`,
    tooTight: (what, gap, way) => `Nur ${gap} Min. nach ${what}, der Weg dauert ${way}`,
    moved: (time, before) => `Neu: ${time} statt ${before}`,
    bring: (items) => `${asBeginning(LIST.de(items))} mitnehmen`,
    until: (when) => `bis ${when}`,
    rain: 'Regen',
    snow: 'Schnee',
    fromHour: (what, hour) => `${what} ab ${hour} Uhr`,
    untilHour: (what, hour) => `${what} bis ${hour} Uhr`,
    betweenHours: (what, from, to) => `${what} von ${from} bis ${to} Uhr`,
    delayed: (time, before, about) => `${about ? 'Etwa ' : ''}${time} statt ${before}`,
    onTime: 'Pünktlich',
    journeyCancelled: 'Fällt aus',
    platform: (number) => `Gleis ${number}`,
    platformPlanned: (number) => `Gleis ${number} laut Fahrplan`,
    platformChanged: (number) => `Neu: Gleis ${number}`,
    officialWarning: 'Amtliche Warnung',
    warning: (name, from, to) => `${name}, ${from} bis ${to} Uhr`,
    warningUntilDay: (name, day, hour) => `${name} bis ${day} ${hour} Uhr`,
    flight: 'Flug',
    journey: (what, to) => (to ? `${what} nach ${to}` : what),
    from: (what, from) => (from ? `${what} aus ${from}` : what),
    arrives: (what) => `${what} kommt an`,
    appointment: 'Termin',
    notFixed: (what) => `${what} (noch nicht fest)`,
    work: 'Arbeit',
    workDay: (time) => `Arbeit bis ${time}`,
    todayWith: (what) => `Heute mit ${what}`,
    with: (what) => `Mit ${what}`,
    lastWeekUntil: (time) => `Letzte Woche bis ${time}`,
    putOut: (bin) => `${bin} rausstellen`,
    away: ({ name, place, back, localTime }) => `${name} ist in ${place}, zurück ${back}${localTime ? `, dort ist es ${localTime}` : ''}`,
    birthday: (name, day) => `${name} hat ${day} Geburtstag`,
    calendarRead: (when) => `Kalender zuletzt gelesen ${when}`,
    air: { alder: 'Erlenpollen', birch: 'Birkenpollen', grass: 'Gräserpollen', mugwort: 'Beifußpollen', ragweed: 'Ambrosiapollen', olive: 'Olivenpollen', air: 'Luft' },
    airLevels: { high: 'hoch', very_high: 'sehr hoch', poor: 'schlecht', very_poor: 'sehr schlecht', extremely_poor: 'extrem schlecht' },
    uv: (value, time) => `UV ${value} gegen ${time}`,
    calendarNeverRead: 'Ein Kalender konnte noch nie gelesen werden',
  },
  en: {
    list: LIST.en,
    today: 'today',
    tomorrow: 'tomorrow',
    yesterday: 'yesterday',
    now: { day: 'Now', time: '' },
    tonight: { day: 'Tonight', time: '' },
    byMode: { public_transport: ' by bus and train', walk: ' on foot' },
    leave: (time, { exact, mode = '', minutes = null }) => `Leave ${exact ? 'at' : 'around'} ${time}${mode}${minutes === null ? '' : `, in ${minutes} min`}`,
    leaveNow: 'Leave now',
    meet: (time) => `Meet at ${time}`,
    connection: (line, time) => `${line} at ${time}`,
    clash: (what, from, to) => `Overlaps with ${what}, ${from} to ${to}`,
    whoTakesOver: 'Who can do it?',
    whoGoesAlong: 'Who goes along?',
    busyUntil: (name, what, time) => `${name}: ${what} until ${time}`,
    isIn: (name, place) => `${name} is in ${place}`,
    tooTight: (what, gap, way) => `Only ${gap} min after ${what}, the way takes ${way}`,
    moved: (time, before) => `New time: ${time} instead of ${before}`,
    bring: (items) => `Bring ${LIST.en(items)}`,
    until: (when) => `until ${when}`,
    rain: 'Rain',
    snow: 'Snow',
    fromHour: (what, hour) => `${what} from ${hour}:00`,
    untilHour: (what, hour) => `${what} until ${hour}:00`,
    betweenHours: (what, from, to) => `${what} from ${from}:00 to ${to}:00`,
    delayed: (time, before, about) => `Delayed to ${about ? 'about ' : ''}${time}`,
    onTime: 'On time',
    journeyCancelled: 'Cancelled',
    platform: (number) => `Platform ${number}`,
    platformPlanned: (number) => `Platform ${number} per timetable`,
    platformChanged: (number) => `New: platform ${number}`,
    officialWarning: 'Official warning',
    warning: (name, from, to) => `${name}, ${from}:00 to ${to}:00`,
    warningUntilDay: (name, day, hour) => `${name} until ${day} ${hour}:00`,
    flight: 'Flight',
    journey: (what, to) => (to ? `${what} to ${to}` : what),
    from: (what, from) => (from ? `${what} from ${from}` : what),
    arrives: (what) => `${what} arrives`,
    appointment: 'appointment',
    notFixed: (what) => `${what} (not fixed yet)`,
    work: 'work',
    workDay: (time) => `work until ${time}`,
    todayWith: (what) => `Today with ${what}`,
    with: (what) => `With ${what}`,
    lastWeekUntil: (time) => `Last week until ${time}`,
    putOut: (bin) => `Put out: ${bin}`,
    away: ({ name, place, back, localTime }) => `${name} is in ${place}, back ${back}${localTime ? `, it is ${localTime} there` : ''}`,
    birthday: (name, day) => `It is ${name}'s birthday ${day}`,
    calendarRead: (when) => `Calendar last read ${when}`,
    air: { alder: 'Alder pollen', birch: 'Birch pollen', grass: 'Grass pollen', mugwort: 'Mugwort pollen', ragweed: 'Ragweed pollen', olive: 'Olive pollen', air: 'Air' },
    airLevels: { high: 'high', very_high: 'very high', poor: 'poor', very_poor: 'very poor', extremely_poor: 'extremely poor' },
    uv: (value, time) => `UV ${value} around ${time}`,
    calendarNeverRead: 'A calendar has never been read',
  },
};

// Warnings of the German weather service by code. A code that is not here is not shown.
const WARNINGS = {
  22: { de: 'Frost', en: 'Frost' },
  24: { de: 'Glätte', en: 'Icy roads' },
  31: { de: 'Gewitter', en: 'Thunderstorms' },
  ...Object.fromEntries([33, 34, 36, 38].map((code) => [code, { de: 'Starkes Gewitter', en: 'Strong thunderstorms' }])),
  ...Object.fromEntries([40, 41, 42, 44, 45, 46, 48, 49].map((code) => [code, { de: 'Schweres Gewitter', en: 'Severe thunderstorms' }])),
  51: { de: 'Windböen', en: 'Wind gusts' },
  52: { de: 'Sturmböen', en: 'Gale-force gusts' },
  53: { de: 'Schwere Sturmböen', en: 'Storm gusts' },
  54: { de: 'Orkanartige Böen', en: 'Violent storm gusts' },
  55: { de: 'Orkanböen', en: 'Hurricane-force gusts' },
  56: { de: 'Extreme Orkanböen', en: 'Extreme hurricane-force gusts' },
  59: { de: 'Nebel', en: 'Fog' },
  61: { de: 'Starkregen', en: 'Heavy rain' },
  62: { de: 'Heftiger Starkregen', en: 'Very heavy rain' },
  63: { de: 'Dauerregen', en: 'Persistent rain' },
  64: { de: 'Ergiebiger Dauerregen', en: 'Heavy persistent rain' },
  65: { de: 'Extrem ergiebiger Dauerregen', en: 'Extremely heavy persistent rain' },
  66: { de: 'Extrem heftiger Starkregen', en: 'Extremely heavy rain' },
  70: { de: 'Leichter Schneefall', en: 'Light snow' },
  71: { de: 'Schneefall', en: 'Snow' },
  72: { de: 'Starker Schneefall', en: 'Heavy snow' },
  73: { de: 'Extrem starker Schneefall', en: 'Extremely heavy snow' },
  74: { de: 'Schneeverwehungen', en: 'Drifting snow' },
  75: { de: 'Starke Schneeverwehungen', en: 'Heavy drifting snow' },
  82: { de: 'Strenger Frost', en: 'Severe frost' },
  84: { de: 'Glätte', en: 'Icy roads' },
  85: { de: 'Glatteis', en: 'Black ice' },
  87: { de: 'Glatteis', en: 'Black ice' },
  88: { de: 'Tauwetter', en: 'Thaw' },
  89: { de: 'Starkes Tauwetter', en: 'Heavy thaw' },
};
// The ones that matter on the way to an entry although they are weak.
const ON_THE_ROAD = [24, 31, 51, 59, 70, 71, 84, 85, 87];

const DATE_LOCALE = { de: 'de-DE', en: 'en-GB' };
const formatDay = (day, locale, options) => new Intl.DateTimeFormat(DATE_LOCALE[locale], { ...options, timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));

// The day as people say it in the middle of a sentence. On a Thursday, "Thursday" would mean today or next week, so a
// weekday stands only for the six days that come next.
const dayWord = (day, today, locale) => {
  const ahead = dayKeyDiff(today, day);
  if (ahead === 0) return WORDS[locale].today;
  if (ahead === 1) return WORDS[locale].tomorrow;
  if (ahead === -1) return WORDS[locale].yesterday;
  return ahead > 1 && ahead < 7
    ? formatDay(day, locale, { weekday: 'long' })
    : formatDay(day, locale, { day: 'numeric', month: 'long' });
};

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

module.exports = { ON_THE_ROAD, WARNINGS, WORDS, capital, dayWord };
