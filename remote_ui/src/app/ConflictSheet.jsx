import { typeAt } from '../settings/changes.js';
import { homeOf } from '../settings/homes.js';
import { settings, useSettings } from '../settings/index.js';
import { isSame } from '../settings/merge.js';
import { getAt, idOf, isObject, partsOf } from '../settings/paths.js';
import { changeText } from '../settings/words.js';
import { isColor } from '../modules/homeassistant/tileColors.js';
import { Drawing } from '../pages/mirror/Drawing.jsx';
import { useTexts } from '../texts/index.js';
import { Button } from '../ui/Button.jsx';
import { GOOD_COLORS } from '../ui/goodColors.js';
import { Dot } from '../ui/Lead.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { useNames } from './useNames.js';

// A stored value in words.
const valueText = (value, { page, label }, names, texts) => {
  const { nothing, on, off } = texts.shell.both;
  const choice = texts[page]?.choices?.[label]?.[value];
  if (choice) return choice;
  if (typeof value === 'boolean') return value ? on : off;
  if (Array.isArray(value)) return texts.format.list(value.map((each) => (isObject(each) && names[idOf(each)]) || String(idOf(each)))) || nothing;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return texts.format.day(value);
  if (/^\d{2}-\d{2}$/.test(value)) return texts.format.dayOfYear(`2024-${value}`); // a leap year has every day
  return String(value ?? '') || nothing;
};

const Color = ({ value }) => {
  const { colors } = useTexts().shell;
  if (!value) return colors.standard;
  const [name = 'other'] = Object.entries(GOOD_COLORS).find(([, color]) => color === value.toLowerCase()) ?? [];
  // Two other colours are both "Another colour".
  return <span className="inline-flex items-center gap-2"><Dot color={value} />{colors[name]}{name === 'other' && ` ${value.toUpperCase()}`}</span>;
};

const ownerText = (tree, id, texts) => {
  const people = tree.household.members.filter(({ calendarIds }) => calendarIds.includes(id)).map(({ name }) => name);
  if (people.length) return texts.format.list(people);
  const { role, info } = tree.household.calendarRoles[id] ?? {};
  const { owner, information } = texts.people.choices;
  return (role === 'info' && information[info]) || owner[role] || texts.shell.both.nothing;
};

// What one side has: the settings of this page or of the mirror.
const Side = ({ tree, home, paths, names }) => {
  const texts = useTexts();
  if (home.address === 'connections/ai' && ['provider', 'model'].includes(home.label)) {
    const { provider, model } = tree.services.llm;
    return [texts.connections.choices.provider[provider], model].filter(Boolean).join(', ');
  }
  if (home.label === 'owner') return ownerText(tree, home.thing, texts);
  if (home.label === 'collections') {
    const { people: { bin }, format, shell } = texts;
    return format.list(getAt(tree, paths[0]).map(({ from, to }) => bin.inShort(format.dayOfYear(from), to && format.dayOfYear(to)))) || shell.both.nothing;
  }
  // A place has a name and its coordinates.
  const values = paths.map((path) => getAt(tree, path));
  if (home.label === 'color' || isColor(values[0])) return <Color value={values[0]} />;
  return valueText(values.find((value) => typeof value === 'string') ?? values[0], home, names, texts);
};

const Choice = ({ title, children, button, onChoose }) => (
  <div className="flex flex-wrap items-center gap-3 rounded-control border border-line bg-card py-2.5 pl-4 pr-2.5">
    <div className="min-w-0 flex-1 basis-[4.5rem]"><p className="text-small text-soft">{title}</p><p className="font-semibold">{children}</p></div>
    <Button onClick={onChoose}>{button}</Button>
  </div>
);

// Where the parts stand is one answer for the whole layout. A drawing shows it, with the parts that differ in pink.
const Places = ({ tree, side, differ, names }) => {
  const { mirror } = useTexts();
  const { places } = tree.layouts[side];
  return (
    <>
      <Drawing places={places} side={side} typeOf={(id) => tree.modules[id]?.type} marked={differ} className={`mt-1.5 ${side === 'portrait' ? 'w-24' : 'w-36'} max-w-full`} />
      <span className="sr-only">{places.filter(({ id }) => differ.includes(id)).map((place) => mirror.part(names[place.id], place)).join('. ')}</span>
    </>
  );
};
const differing = (side, ...trees) => {
  const [here, there] = trees.map((tree) => new Map(tree.layouts[side].places.map((place) => [place.id, place])));
  return [...new Set([...here.keys(), ...there.keys()])].filter((id) => !isSame(here.get(id), there.get(id)));
};

//   question  [{ key, path, gone? }], all with one key (settings/mergeSettings.js)
const Question = ({ question, names }) => {
  const texts = useTexts();
  const { both } = texts.shell;
  const { saved, draft } = useSettings();
  const [{ key, path, gone }] = question;
  const decide = (whose) => () => settings.decide(key, whose);
  // One side removed what the other one changed.
  if (gone) {
    const isGoneHere = getAt(draft, gone) === undefined;
    const name = names[partsOf(gone).at(-1)] || both.something;
    return (
      <div className="grid gap-3">
        <p className="font-semibold">{(isGoneHere ? both.goneHere : both.goneThere)(name)}</p>
        <div className="flex flex-wrap gap-3">
          <Button onClick={decide(isGoneHere ? 'theirs' : 'mine')}>{isGoneHere ? both.keep : both.bringBack}</Button>
          <Button onClick={decide(isGoneHere ? 'mine' : 'theirs')}>{both.remove}</Button>
        </div>
      </div>
    );
  }
  const module = typeAt(draft, path) ?? typeAt(saved, path);
  const home = homeOf(path, module);
  // Columns and rows say nothing to a person.
  const [, side] = /^stands (.*)/.exec(key) ?? [];
  const differ = side && differing(side, draft, saved);
  const show = (tree) => (side ? <Places {...{ tree, side, differ, names }} /> : <Side {...{ tree, home, paths: question.map((each) => each.path), names }} />);
  return (
    <div className="grid gap-2">
      <p className="font-semibold">{side ? both.stands : changeText({ ...home, module }, names, texts)}</p>
      <Choice title={both.yours} button={both.keepYours} onChoose={decide('mine')}>{show(draft)}</Choice>
      <Choice title={both.other} button={both.takeOther} onChoose={decide('theirs')}>{show(saved)}</Choice>
    </div>
  );
};

// The same setting was changed here and on another device. Nobody but the family knows which one is right.
export const ConflictSheet = () => {
  const { shell } = useTexts();
  const { save, both } = useSettings();
  const names = useNames();
  if (save.step !== 'asking' || !both.length) return null;
  const keys = [...new Set(both.map(({ key }) => key))];
  return (
    <Sheet title={shell.both.title} onClose={settings.rest} footer={<Button kind="quiet" onClick={settings.rest}>{shell.both.later}</Button>}>
      <p className="text-soft">{shell.both.text}</p>
      <div className="grid grid-cols-1 gap-5">{keys.map((key) => <Question key={key} question={both.filter((each) => each.key === key)} names={names} />)}</div>
    </Sheet>
  );
};
