import { useState } from 'react';
import { Home, LayoutGrid } from 'lucide-react';
import { expectRestart, mirror as mirrorState } from '../../src/app/mirror.js';
import { route } from '../../src/app/route.js';
import LiveMirror from '../../src/mirror/LiveMirror.jsx';
import { useStore } from '../../src/settings/createStore.js';
import { settings, useSettings } from '../../src/settings/index.js';
import { bringBack, getAt, rowsOf, setAt } from '../../src/settings/paths.js';
import { useTexts } from '../../src/texts/index.js';
import { Button } from '../../src/ui/Button.jsx';
import { Card, Columns, FieldPair, Stack } from '../../src/ui/Card.jsx';
import { Avatar, Dot, IconTile } from '../../src/ui/Lead.jsx';
import { List, More, RemovedRow, Row } from '../../src/ui/List.jsx';
import { Notice } from '../../src/ui/Notice.jsx';
import { Page } from '../../src/ui/Page.jsx';
import { PeopleField } from '../../src/ui/PeopleField.jsx';
import { PlaceField } from '../../src/ui/PlaceField.jsx';
import { Secret } from '../../src/ui/Secret.jsx';
import { Sheet } from '../../src/ui/Sheet.jsx';
import { PlaceContext } from '../../src/ui/place.js';
import { MoveButtons, SortableList } from '../../src/ui/SortableList.jsx';
import { State } from '../../src/ui/State.jsx';
import { ChoiceField, ColorField, DateField, NumberField, SelectField, SwitchField, TextField, WordsField } from '../../src/ui/fields.jsx';

// Pages with every part of ui/, for the tests of the shell. They stand in the place of the real ones and use real settings.
// They also show how a page is written.

const MEMBERS = '/household/members';

const Person = ({ id, place }) => {
  const { draft } = useSettings();
  const texts = useTexts();
  const path = `${MEMBERS}/${id}`;
  const { name } = getAt(draft, path);
  return (
    <Row id={id} lead={<Avatar name={name} place={place} />} title={name} sub="A line under it">
      <FieldPair>
        <TextField path={`${path}/name`} />
        <DateField path={`${path}/birthdate`} />
      </FieldPair>
      <WordsField path={`${path}/tags`} help="Use commas between the words." />
      <ChoiceField path={`${path}/commute/mode`} options={Object.entries(texts.people.choices.usualWay).filter(([way]) => way !== 'train')} />
      <PlaceField path={`${path}/places/school`} />
      <More><SwitchField path={`${path}/allowAgeReveal`} help="Without this it only says that it is the birthday." /></More>
      <div><Button kind="danger" onClick={() => settings.set(path, undefined)}>{texts.shell.remove}</Button></div>
    </Row>
  );
};

const NUMBER = 'calendar_source_3';
const Calendar = () => {
  const { draft } = useSettings();
  const { shell } = useTexts();
  const { role } = draft.household.calendarRoles[NUMBER];
  const people = draft.household.members;
  const value = { people: people.filter(({ calendarIds }) => calendarIds.includes(NUMBER)).map(({ id }) => id), other: role === 'person' ? '' : role };
  const write = (next) => settings.change((tree) => setAt(
    setAt(tree, MEMBERS, tree.household.members.map((member) => ({ ...member, calendarIds: [...member.calendarIds.filter((each) => each !== NUMBER), ...(next.people.includes(member.id) ? [NUMBER] : [])] }))),
    `/household/calendarRoles/${NUMBER}`,
    { role: next.other || 'person', info: next.other === 'info' ? 'bins' : null, work: false, mayLeave: false },
  ));
  return (
    <Row id={NUMBER} lead={<Dot color={draft.services.calendars.colors[NUMBER]} />} title="Müllabfuhr" sub="Web link, city.example.org" state={<State is="works">{shell.mirror.on}</State>}>
      <PeopleField path={`/household/calendarRoles/${NUMBER}`} people={people} others={[['shared', 'Everybody'], ['info', 'Information'], ['ignore', 'Not in the brief']]} value={value} onChange={write} />
      <ColorField standard={null} path={`/services/calendars/colors/${NUMBER}`} />
    </Row>
  );
};

export const TestPeople = () => {
  const { people } = useTexts();
  const { saved, draft } = useSettings();
  return (
    <Page address="people" title={people.title} sub={people.sub}>
      <Columns>
        <Stack>
          <Card title="People" action={<Button>Add</Button>}>
            <List>
              {rowsOf(saved.household.members, draft.household.members).map(({ id, value, isRemoved }, place) => (isRemoved
                ? <li key={id}><RemovedRow name={value.name} onKeep={() => settings.change((tree) => bringBack(tree, saved, `${MEMBERS}/${id}`))} /></li>
                : <Person key={id} id={id} place={place} />))}
            </List>
          </Card>
          <Notice tone="amber" title="Something to know" action={<Button>Do it</Button>}>One sentence about it.</Notice>
        </Stack>
        <Stack>
          <Card title="Calendars"><List><Calendar /></List></Card>
          <Card title="Places"><List><Row id="home" lead={<IconTile icon={Home} />} title={people.names.home} sub={draft.household.home.address}><PlaceField path="/household/home" /></Row></List></Card>
        </Stack>
      </Columns>
    </Page>
  );
};

const TILES = '/modules/ha_1/config/entityCards';
const Tiles = () => {
  const { draft } = useSettings();
  const tiles = getAt(draft, TILES);
  const move = (id, place) => {
    const others = tiles.filter(({ entityId }) => entityId !== id);
    settings.set(TILES, [...others.slice(0, place), tiles.find(({ entityId }) => entityId === id), ...others.slice(place)]);
  };
  return (
    <SortableList label="Tiles" rows={tiles.map(({ entityId, name }) => ({ id: entityId, name: name || entityId }))} onMove={move}>
      {({ id, name }, order) => (
        <List>
          <Row id={id} title={name}>
            <TextField path={`${TILES}/${id}/name`} />
            <ColorField standard="" path={`${TILES}/${id}/color`} />
            <MoveButtons {...order} />
          </Row>
        </List>
      )}
    </SortableList>
  );
};

// At "#/mirror/picture": the live picture beside its fields, as it stands on the designer.
const TestPicture = () => {
  const { mirror } = useTexts();
  const { draft } = useSettings();
  const { answer } = useStore(mirrorState);
  return (
    <Page address="mirror" title={mirror.title} sub={mirror.sub}>
      <Columns>
        <div className="max-w-[360px]"><LiveMirror settings={draft} size={answer?.mirror} /></div>
        <Card title="Look">
          <div className="grid gap-4">
            <ColorField path="/theme/accentColor" />
            <NumberField path="/theme/fontSizeBase" min={12} max={32} unit="px" />
            <SwitchField path="/festive/birthday/enabled" />
          </div>
        </Card>
      </Columns>
    </Page>
  );
};

export const TestMirror = () => {
  const { mirror } = useTexts();
  const { parts } = useStore(route);
  const { draft } = useSettings();
  // A page with a fault: it cannot show this one size.
  if (parts[0] === 'fault' && draft.theme.fontSizeBase === 13) throw new Error('A fault in the page');
  if (parts[0] === 'picture') return <TestPicture />;
  return (
    <Page address="mirror" title={mirror.title} sub={mirror.sub}>
      <Columns>
        <Stack>
          <Card title="Look">
            <div className="grid gap-4">
              <NumberField path="/theme/fontSizeBase" min={12} max={32} unit="px" />
              <SelectField path="/theme/fontFamily" />
              <ColorField path="/theme/accentColor" />
              <SwitchField path="/festive/birthday/enabled" />
            </div>
          </Card>
          <Card title="Weather"><PlaceField isTown path="/modules/weather_1/config" /></Card>
        </Stack>
        <Card title="Smart Home" help="In their order"><PlaceContext.Provider value="mirror/ha_1"><Tiles /></PlaceContext.Provider></Card>
      </Columns>
    </Page>
  );
};

export const TestConnections = () => {
  const { connections } = useTexts();
  const [isOpen, setIsOpen] = useState(false);
  const [note, setNote] = useState('');
  return (
    <Page address="connections" title={connections.title} sub={connections.sub} back={{ to: 'home', label: 'Home' }}>
      <Card title="Keys">
        <List label="Keys">
          <Row id="googleRoutes" lead={<IconTile icon={LayoutGrid} />} title="Google Routes" sub="Ways by car with traffic" state={<State is="works">Works</State>}>
            <Secret name="routes.google" service="Google Routes" title="Replace the Google Routes key" where="You find it in the Google Cloud console." />
          </Row>
          <Row id="homeAssistant" lead={<IconTile icon={LayoutGrid} />} title="Home Assistant" state={<State is="problem">Signed out</State>}>
            <Secret name="homeAssistant" service="Home Assistant" title="Connect Home Assistant" fields={['address']} isRefused />
          </Row>
          <Row id="aviationStack" lead={<IconTile icon={LayoutGrid} />} title="AviationStack" state={<State is="off">No key</State>}>
            <Secret name="flights.aviationstack" service="AviationStack" title="The AviationStack key" where="You find it on their page." />
          </Row>
        </List>
        <Button onClick={() => setIsOpen(true)}>Write a note</Button>
        <Button onClick={expectRestart}>Restart the mirror</Button>
        {isOpen && (
          <Sheet title="A note" isTouched={Boolean(note)} onClose={() => { setIsOpen(false); setNote(''); }} footer={<Button kind="main">Send</Button>}>
            <TextField label="Note" value={note} onChange={setNote} />
          </Sheet>
        )}
      </Card>
    </Page>
  );
};
