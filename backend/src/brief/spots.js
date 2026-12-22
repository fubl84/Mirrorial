// Where the places of the next days are. Coordinates in household.json may be the first hit of an old search, so an address
// is looked up again and has to be found with street and number. Coordinates that the user picked count as they are.
//
//   places   from live/places.js
//   Spots    Map: text as it stands in an entry or in the household -> { lat, lon, ... }. What is not in it is unknown

const { fold } = require('./text');

const HOUR = 3600000;
const AHEAD = 48 * HOUR;
const STILL_ASKED = 12 * HOUR; // so long after its end the delay of a journey may be asked for

const ownPlacesOf = ({ home, savedPlaces = [] }) => [
  { label: home?.label, address: home?.address, location: home?.location },
  ...savedPlaces.map(({ name, address, location }) => ({ label: name, address, location })),
].filter(({ address }) => address);

const questionFor = ({ text, evidence }, household, privacyMode) => {
  const own = ownPlacesOf(household);
  const place = own.find(({ label, address }) => [label, address].some((name) => name && fold(name) === fold(text)));
  return {
    text,
    query: place?.address || text,
    options: {
      saved: own.filter(({ location }) => location?.picked),
      home: { location: household.home?.location },
      evidence: place ? 'user' : evidence,
      privacyMode,
    },
  };
};

const textsOf = ({ entries, now }) => entries
  .filter((entry) => !entry.tentative && entry.start - now <= AHEAD && entry.end + STILL_ASKED > now)
  .flatMap(({ place, journey }) => [place, ...(journey?.mode === 'train' && journey.to ? [{ value: journey.to, evidence: 'number' }] : [])])
  .filter(({ value, evidence }) => value && evidence !== 'route') // an airport is in the table
  .map(({ value, evidence }) => ({ text: value, evidence }));

const homeQuestion = ({ household, privacyMode }) => (household.home?.address
  ? [questionFor({ text: household.home.address, evidence: 'user' }, household, privacyMode)]
  : []);
const questionsOf = ({ household, privacyMode, ...input }) => [
  ...homeQuestion({ household, privacyMode }),
  ...textsOf(input).map((text) => questionFor(text, household, privacyMode)),
];

// What is known without asking anybody.
const knownSpots = (places, input) => new Map(questionsOf(input)
  .map(({ text, query, options }) => [text, places.known(query, options)?.value])
  .filter(([, spot]) => spot));

// Asks for the places that nobody has looked up yet. What was found is known even when it could not be written to the disk.
const askForSpots = async (places, input, onError) => {
  for (const { query, options } of questionsOf(input)) {
    await places.find(query, options).catch(onError);
  }
};

// The household with the exact spot of its home. A full address also says the town and the state, which the old search
// for the settings page never found.
const withKnownHome = (places, { household, privacyMode }) => {
  const [question] = homeQuestion({ household, privacyMode });
  const spot = question && places.known(question.query, question.options)?.value;
  if (!spot?.town) return household;
  const location = { name: spot.town, admin1: spot.state, latitude: spot.lat, longitude: spot.lon, timezone: spot.zone };
  return { ...household, home: { ...household.home, location } };
};

module.exports = { askForSpots, knownSpots, withKnownHome };
