// Builds src/brief/data/airports.json. Run by hand: node scripts/buildAirports.js (takes about ten minutes).
//
// Airports with scheduled flights and their coordinates come from OurAirports (public domain), the German and English
// name of the city from Wikidata (CC0), the time zone at the coordinates from Open-Meteo.

const fs = require('fs');
const path = require('path');

const AIRPORTS_URL = 'https://davidmegginson.github.io/ourairports-data/airports.csv';
const WIKIDATA_URL = 'https://query.wikidata.org/sparql';
const ZONES_URL = 'https://api.open-meteo.com/v1/forecast';
const TARGET = path.join(__dirname, '../src/brief/data/airports.json');
const HEADERS = { 'User-Agent': 'Mirrorial-build/1.0' };
const SETTLEMENT = 'wd:Q486972';
const METROPOLIS = /metropol|metroplex/i; // "Dallas-Fort Worth metroplex" is a settlement too
// Where the label in Wikidata is not what people write in a calendar.
const EVERYDAY_NAMES = { 'New York City': 'New York', 'Frankfurt am Main': 'Frankfurt', 'Klagenfurt am Wörthersee': 'Klagenfurt' };
// Where people name the island or the capital and not the town next to the runway.
const KNOWN_AS = {
  ACE: ['Lanzarote', 'Lanzarote'],
  FUE: ['Fuerteventura', 'Fuerteventura'],
  IAD: ['Washington', 'Washington'],
  KEF: ['Reykjavík', 'Reykjavík'],
  LPA: ['Gran Canaria', 'Gran Canaria'],
  SVQ: ['Sevilla', 'Seville'],
  TFN: ['Teneriffa', 'Tenerife'],
  TFS: ['Teneriffa', 'Tenerife'],
};

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const chunksOf = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, index) => list.slice(index * size, (index + 1) * size));

const request = async (url, options = {}) => {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(url, { ...options, headers: { ...HEADERS, ...options.headers } });
    if (response.ok) return response;
    if (attempt === 4) throw new Error(`${response.status} from ${new URL(url).host}`);
    await wait(attempt * 30000);
  }
};

const parseCsv = (text) => {
  const rows = text.split('\n').filter(Boolean).map((line) => Array.from(
    line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g),
    ([, quoted, plain]) => (quoted ?? plain).replace(/""/g, '"').trim(),
  ));
  const [header, ...records] = rows;
  return records.map((record) => Object.fromEntries(header.map((name, index) => [name, record[index]])));
};

const loadAirports = async () => {
  const rows = parseCsv(await (await request(AIRPORTS_URL)).text());
  return rows.filter((row) => row.scheduled_service === 'yes' && /_airport$/.test(row.type) && /^[A-Z]{3}$/.test(row.iata_code));
};

// code -> [{ en, de, population }], only towns and cities: Wikidata also lists regions that an airport serves.
const loadCities = async (codes) => {
  const cities = new Map(codes.map((code) => [code, []]));
  for (const chunk of chunksOf(codes, 200)) {
    const query = `SELECT DISTINCT ?iata ?en ?de ?population WHERE {
      VALUES ?iata { ${chunk.map((code) => `"${code}"`).join(' ')} }
      ?airport wdt:P238 ?iata; wdt:P931 ?city.
      FILTER EXISTS { ?city wdt:P31/wdt:P279* ${SETTLEMENT} }
      ?city rdfs:label ?en. FILTER(LANG(?en) = "en")
      OPTIONAL { ?city rdfs:label ?de. FILTER(LANG(?de) = "de") }
      OPTIONAL { ?city wdt:P1082 ?population. }
    }`;
    const response = await request(WIKIDATA_URL, {
      method: 'POST',
      headers: { Accept: 'application/sparql-results+json' },
      body: new URLSearchParams({ query }),
    });
    (await response.json()).results.bindings.forEach(({ iata, en, de, population }) => {
      cities.get(iata.value).push({ en: en.value, de: (de || en).value, population: Number(population?.value) || 0 });
    });
    await wait(1000);
  }
  return cities;
};

const loadZones = async (airports) => {
  const zones = [];
  for (const chunk of chunksOf(airports, 100)) {
    const params = new URLSearchParams({
      latitude: chunk.map((airport) => airport.latitude_deg).join(','),
      longitude: chunk.map((airport) => airport.longitude_deg).join(','),
      timezone: chunk.map(() => 'auto').join(','),
      forecast_days: '1',
      daily: 'weather_code',
    });
    const answers = await (await request(`${ZONES_URL}?${params}`)).json();
    zones.push(...answers.map((answer) => answer.timezone));
    await wait(11000);
  }
  return zones;
};

// The city in the name of the airport ("Milan Malpensa"), else the biggest one it serves, else the town it stands in.
const cityOf = (airport, served) => {
  const position = (city) => {
    const index = airport.name.indexOf(city.en);
    return index < 0 ? Infinity : index;
  };
  const [best] = served.filter((city) => !METROPOLIS.test(city.en)).sort((a, b) => (position(a) - position(b)) || (b.population - a.population));
  const town = airport.municipality.split(/[(,/]/)[0].trim();
  return best || { en: town, de: town };
};

const main = async () => {
  const airports = await loadAirports();
  const cities = await loadCities(airports.map((airport) => airport.iata_code));
  const zones = await loadZones(airports);
  const lines = airports
    .flatMap((airport, index) => {
      const { en, de } = cityOf(airport, cities.get(airport.iata_code));
      const round = (value) => Math.round(Number(value) * 100) / 100;
      const names = KNOWN_AS[airport.iata_code] || [EVERYDAY_NAMES[de] || de, EVERYDAY_NAMES[en] || en];
      const row = [...names, round(airport.latitude_deg), round(airport.longitude_deg), zones[index]];
      return names[0] ? [`${JSON.stringify(airport.iata_code)}: ${JSON.stringify(row)}`] : [];
    })
    .sort();
  fs.writeFileSync(TARGET, `{\n${lines.join(',\n')}\n}\n`);
  console.log(`${lines.length} airports, ${Math.round(fs.statSync(TARGET).size / 1024)} KB`);
};

main();
