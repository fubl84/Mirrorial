import { Home as House, MapPin, Plus, TrainFront } from 'lucide-react';
import { goToSetting } from '../../app/route.js';
import { settings, useSettings } from '../../settings/index.js';
import { bringBack, getAt, newId, pathTo, rowsOf, setAt } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { IconTile } from '../../ui/Lead.jsx';
import { List, RemovedRow, Row } from '../../ui/List.jsx';
import { PlaceField } from '../../ui/PlaceField.jsx';
import { ChoiceField, TextField, WordsField } from '../../ui/fields.jsx';
import { RemoveButton } from './RemoveButton.jsx';

const PLACES = '/household/savedPlaces';
const TRAVEL = '/services/travel';
const NEAR = ['closestTrainStation', 'homeAirport', 'closestBusStation', 'closestTubeStation'];

const newPlace = (id) => ({ id, name: '', address: '', category: 'general', indoor: false, tags: [], location: null });

const Address = ({ place: { address, location } }) => {
  const { people } = useTexts();
  if (!address.trim()) return people.place.noAddress;
  return <>{address}{!location && <span className="text-amber">{`. ${people.notOnMap}`}</span>}</>;
};

const Home = () => {
  const { draft } = useSettings();
  const { people } = useTexts();
  // Nobody has said how the family travels: '' on the mirror.
  const { auto, car, public_transport, bike, walk } = people.choices.usualWay;
  return (
    <Row id="home" lead={<IconTile icon={House} />} title={people.names.home} sub={<Address place={draft.household.home} />}>
      <PlaceField path="/household/home" />
      <ChoiceField path="/household/travelMode" label={people.place.waysOfAll} options={[['', auto], ...Object.entries({ car, public_transport, bike, walk })]} />
    </Row>
  );
};

const SavedPlace = ({ id }) => {
  const { draft } = useSettings();
  const { people } = useTexts();
  const path = `${PLACES}${pathTo(id)}`;
  const place = getAt(draft, path);
  return (
    <Row id={id} lead={<IconTile icon={MapPin} />} title={place.name || people.noName} sub={<Address place={place} />}>
      <TextField path={`${path}/name`} />
      <PlaceField path={path} />
      <WordsField path={`${path}/tags`} help={people.place.namesHelp} />
      <RemoveButton name={place.name || people.noName} onClick={() => settings.set(path, undefined)} />
    </Row>
  );
};

const Near = () => {
  const { draft } = useSettings();
  const { people } = useTexts();
  const { travel } = draft.services;
  return (
    <Row id="near" lead={<IconTile icon={TrainFront} />} title={people.names.near} sub={NEAR.map((key) => travel[key]).filter(Boolean).join(', ') || people.place.nearHelp}>
      <p className="text-small text-soft">{people.place.nearHelp}</p>
      {NEAR.map((key) => <TextField key={key} path={`${TRAVEL}/${key}`} />)}
    </Row>
  );
};

export const Places = () => {
  const { people, shell } = useTexts();
  const { saved, draft } = useSettings();
  const add = () => {
    const id = newId('place');
    settings.change((tree) => setAt(tree, `${PLACES}/${id}`, newPlace(id)));
    goToSetting(`${PLACES}/${id}/name`, settings.get().draft);
  };
  return (
    <Card title={people.place.title} action={<Button icon={Plus} onClick={add} aria-label={`${shell.add}: ${people.settings.savedPlace}`}>{shell.add}</Button>}>
      <List label={people.place.title}>
        <Home />
        {rowsOf(saved.household.savedPlaces, draft.household.savedPlaces).map(({ id, value, isRemoved }) => (isRemoved
          ? <li key={id}><RemovedRow name={value.name || people.noName} onKeep={() => settings.change((tree) => bringBack(tree, saved, `${PLACES}${pathTo(id)}`))} /></li>
          : <SavedPlace key={id} id={id} />))}
        <Near />
      </List>
    </Card>
  );
};
