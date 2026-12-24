import { Cake } from 'lucide-react';
import { goToSetting, hrefOf } from '../../app/route.js';
import { settings, useSetting, useSettings } from '../../settings/index.js';
import { getAt, newId, pathTo, rowsOf, setAt } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { AddButton } from '../../ui/Button.jsx';
import { Card, FieldPair } from '../../ui/Card.jsx';
import { Avatar } from '../../ui/Lead.jsx';
import { List, More, Row } from '../../ui/List.jsx';
import { PlaceField } from '../../ui/PlaceField.jsx';
import { ChoiceField, DateField, SwitchField, TextField, WordsField } from '../../ui/fields.jsx';
import { EmailsField } from './EmailsField.jsx';
import { RemoveThing, Removed } from './Removable.jsx';

const MEMBERS = '/household/members';
const CHILD_UNTIL = 18;
const NURSERY_UNTIL = 6;
// What the mirror stores for a place that nobody has given a name.
const NAMELESS = { work: 'Work', school: 'School' };

const newMember = (id) => ({
  id, name: '', nickname: '', birthdate: '', emails: [], calendarIds: [], tags: [], shareInBrief: true, allowAgeReveal: false, commute: { mode: 'auto' },
  places: { work: { label: NAMELESS.work, address: '', location: null }, school: { label: NAMELESS.school, address: '', location: null } },
});

const ageOf = (birthdate) => {
  const [birth, now] = [new Date(`${birthdate}T00:00`), new Date()];
  const isBefore = now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate());
  return Number.isNaN(birth.getTime()) ? null : now.getFullYear() - birth.getFullYear() - (isBefore ? 1 : 0);
};
const placeName = (places, kind) => (places[kind].label === NAMELESS[kind] ? '' : places[kind].label) || places[kind].address;

// "9 years. School: Lindenschule."
const Summary = ({ member: { birthdate, places, commute } }) => {
  const { people: { person: t, notOnMap } } = useTexts();
  const age = ageOf(birthdate);
  const isChild = age !== null && age >= 0 && age < CHILD_UNTIL;
  const kind = (isChild ? ['school', 'work'] : ['work', 'school']).find((each) => placeName(places, each));
  const words = [
    isChild && t.years(age),
    kind && t[kind === 'school' && isChild && age < NURSERY_UNTIL ? 'nursery' : kind](placeName(places, kind)),
    t.goes[commute.mode],
  ].filter(Boolean).join(' ');
  const isLost = Object.values(places).some(({ address, location }) => address.trim() && !location);
  return <>{words}{isLost && <span className="text-amber">{` ${notOnMap}`}</span>}</>;
};

// The name of the school or the work, as the mirror says it.
const PlaceName = ({ path, kind }) => {
  const { people: { person: t } } = useTexts();
  const { value, set } = useSetting(path);
  return <TextField path={path} help={t.placeHelp} value={value === NAMELESS[kind] ? '' : value} onChange={(name) => set(name.trim() ? name : NAMELESS[kind])} />;
};

const Person = ({ id, place }) => {
  const { draft } = useSettings();
  const { people } = useTexts();
  const { person: t, choices: { usualWay } } = people;
  const path = `${MEMBERS}${pathTo(id)}`;
  const member = getAt(draft, path);
  const { name, birthdate, commute } = member;
  const age = ageOf(birthdate);
  const kinds = age !== null && age < CHILD_UNTIL ? ['school', 'work'] : ['work', 'school'];
  // The mirror knows two words for bus and train. The stored one stays.
  const unused = commute.mode === 'train' ? 'public_transport' : 'train';
  const ways = Object.entries({ ...usualWay, auto: t.asEverybody }).filter(([way]) => way !== unused);
  return (
    <Row id={id} lead={<Avatar name={name} place={place} />} title={name || people.noName} sub={<Summary member={member} />}>
      <FieldPair>
        <TextField path={`${path}/name`} />
        <DateField path={`${path}/birthdate`} />
      </FieldPair>
      <a href={hrefOf('mirror/celebrations')} className="-mt-3 inline-flex min-h-[44px] w-fit items-center gap-2 rounded-lg text-label font-semibold text-pink"><Cake size={18} aria-hidden />{t.toCelebrations}</a>
      <TextField path={`${path}/nickname`} help={t.namesHelp} />
      <More label={t.more}>
        {kinds.map((kind) => (
          <div key={kind} className="grid gap-4">
            <PlaceName path={`${path}/places/${kind}/label`} kind={kind} />
            <PlaceField path={`${path}/places/${kind}`} />
          </div>
        ))}
        <ChoiceField path={`${path}/commute/mode`} options={ways} />
        <WordsField path={`${path}/tags`} help={t.wordsHelp} />
        <EmailsField path={`${path}/emails`} help={t.emailsHelp} />
        <SwitchField path={`${path}/shareInBrief`} help={t.namedHelp} />
        <SwitchField path={`${path}/allowAgeReveal`} help={t.ageHelp} />
      </More>
      <RemoveThing path={path} name={name || people.noName} />
    </Row>
  );
};

export const People = () => {
  const { people } = useTexts();
  const { saved, draft } = useSettings();
  const { members } = draft.household;
  const add = () => {
    const id = newId('member');
    settings.change((tree) => setAt(tree, `${MEMBERS}/${id}`, newMember(id)));
    goToSetting(`${MEMBERS}/${id}/name`, settings.get().draft);
  };
  return (
    <Card title={people.person.title} action={<AddButton onClick={add} what={people.settings.person} />}>
      {!members.length && <p className="text-soft">{people.person.none}</p>}
      <List label={people.person.title}>
        {rowsOf(saved.household.members, members).map(({ id, value, isRemoved }) => (isRemoved
          ? <Removed key={id} id={id} path={`${MEMBERS}${pathTo(id)}`} name={value.name || people.noName} />
          : <Person key={id} id={id} place={members.indexOf(value)} />))}
      </List>
    </Card>
  );
};
