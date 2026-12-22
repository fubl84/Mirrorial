const { addDaysToKey } = require('../time/zone');

// Public and school holidays of a region such as DE-HH, from the day before to two weeks ahead.

const ENDPOINT = 'https://openholidaysapi.org';
const DAYS_AHEAD = 14;

// A comment names the part it is limited to: the school holidays of Schleswig-Holstein also come with those of Sylt and
// Föhr. A group is a kind of school, and ABS are the general ones.
const isForEverybody = ({ comment, groups }) => !comment?.length
  && (!groups?.length || groups.some(({ code }) => code.endsWith('-ABS')));

const fetch = async ({ params: { region } }, { http, now, signal }) => {
  const country = region.slice(0, 2);
  const today = new Date(now).toISOString().slice(0, 10);
  const params = {
    countryIsoCode: country,
    ...(region === country ? {} : { subdivisionCode: region }),
    validFrom: addDaysToKey(today, -1),
    validTo: addDaysToKey(today, DAYS_AHEAD),
  };
  const read = async (path, type) => (await http.getJson(`${ENDPOINT}/${path}`, { signal, params }))
    .filter((day) => day.type === type && day.temporalScope === 'FullDay' && isForEverybody(day))
    .filter((day) => day.nationwide || day.subdivisions?.some(({ code }) => code === region))
    .map((day) => ({
      // The name in the language of the country, as people there know it.
      name: (day.name.find(({ language }) => language === country) ?? day.name[0]).text,
      from: day.startDate,
      to: day.endDate,
      school: type === 'School',
    }));
  const holidays = [...await read('PublicHolidays', 'Public'), ...await read('SchoolHolidays', 'School')];
  return { status: 'live', value: { holidays } };
};

module.exports = {
  id: 'openHolidays',
  kinds: ['holidays'],
  secret: null,
  dailyCap: 20,
  attribution: { text: 'OpenHolidays API', url: 'https://www.openholidaysapi.org/' },
  covers: ({ kind, params }) => kind === 'holidays' && Boolean(params.region),
  example: (now) => ({ key: 'example', kind: 'holidays', eventAt: now, params: { region: 'DE-BE' } }),
  fetch,
};
