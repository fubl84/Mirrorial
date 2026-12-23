import { getAt } from '../settings/paths.js';
import { useSettings } from '../settings/index.js';
import { useTexts } from '../texts/index.js';
import { Button } from '../ui/Button.jsx';
import { PlaceField } from '../ui/PlaceField.jsx';
import { ChoiceField, NumberField, SwitchField, TextField } from '../ui/fields.jsx';

// The settings of the parts that have only a few.

export const ClockForm = ({ path }) => <SwitchField path={`${path}/showSeconds`} />;

export const WeatherForm = ({ path }) => {
  const { modules: { weather: texts } } = useTexts();
  const { draft } = useSettings();
  return (
    <div className="grid gap-4">
      <PlaceField isTown path={path} help={texts.onlyTowns} />
      <TextField path={`${path}/displayName`} help={texts.emptyName} placeholder={getAt(draft, path).location.split(',')[0]} />
    </div>
  );
};

export const CalendarForm = ({ path }) => {
  const { modules: { calendar: texts } } = useTexts();
  return (
    <div className="grid gap-4">
      <ChoiceField path={`${path}/viewMode`} />
      <NumberField path={`${path}/maxItems`} min={1} max={10} help={texts.inList} />
      <NumberField path={`${path}/daysToShow`} min={1} max={7} help={texts.inCards} />
      <Elsewhere text={texts.which} to="people" button={texts.open} />
    </div>
  );
};

export const BriefForm = () => {
  const { modules: { brief: texts } } = useTexts();
  return <Elsewhere text={texts.text} to="brief" button={texts.open} />;
};

const Elsewhere = ({ text, to, button }) => (
  <div className="grid justify-items-start gap-3">
    <p className="text-soft">{text}</p>
    <Button to={to}>{button}</Button>
  </div>
);

// The fields of an open row. They never make it wider, also not with large text. On a phone they stand below the grip and not
// beside it, because that would leave them too little room.
export const Fields = ({ isBesideGrip, children }) => <div className={`grid min-w-0 grid-cols-1 gap-4 ${isBesideGrip ? 'max-md:-ml-10' : ''}`}>{children}</div>;

// Beside the picture: what is in a part that has a page of its own.
//   names  of its things
export const Inside = ({ names, none }) => (names.length > 0
  ? <ul className="grid gap-1.5">{names.map((name, place) => <li key={place}>{name}</li>)}</ul>
  : <p className="text-soft">{none}</p>);
