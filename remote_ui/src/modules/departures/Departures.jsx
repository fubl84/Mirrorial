import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../app/api.js';
import { settings, useSettings } from '../../settings/index.js';
import { getAt, setAt } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Field, FieldGroup } from '../../ui/Field.jsx';
import { HitList, Hits, SearchLine } from '../../ui/Search.jsx';
import { NumberField } from '../../ui/fields.jsx';
import { chipClass } from '../../ui/styles.js';
import { useField } from '../../ui/useField.js';
import { useLoaded } from '../../ui/useLoaded.js';
import { useTextSearch } from '../../ui/useTextSearch.js';
import { linesOf, toggleLine, toggleWay, wholeLine } from './lines.js';

const loadNear = async () => (await api.post('/departures/stops', {}, { isByItself: true })).stops;

const Near = ({ onPick }) => {
  const { modules: { departures: texts }, format } = useTexts();
  const { draft } = useSettings();
  const { data, problem } = useLoaded(loadNear, undefined, texts.problems);
  const distance = (meters) => (meters < 1000 ? texts.meters(meters) : texts.kilometers(format.number(Math.round(meters / 100) / 10)));
  if (draft.services.llm.privacyMode === 'local-only') return <p className="mt-3 text-small text-soft">{texts.nearIsOff}</p>;
  if (!draft.household.home.location) return <p className="mt-3 text-small text-soft">{texts.noHome}</p>;
  if (problem) return <p className="mt-3 text-small text-amber">{problem}</p>;
  return data?.length > 0 && <HitList title={texts.near} hits={data.map((stop) => ({ ...stop, label: stop.name, note: distance(stop.meters) }))} onPick={onPick} />;
};

const StopField = ({ path }) => {
  const { modules: { departures: texts }, shell } = useTexts();
  const field = useField({ path: `${path}/stop` });
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState('');
  const box = useRef(null);
  const wasChosen = useRef(false);
  const { search, find, forget } = useTextSearch(async (words) => (
    (await api.post('/departures/stops', { text: words })).stops.map((stop) => ({ ...stop, label: [stop.name, stop.town].filter(Boolean).join(', ') }))
  ), texts.problems);
  const { name, town } = field.value;
  // What was pressed is gone. So the focus goes to what stands in its place.
  useEffect(() => {
    if (wasChosen.current) box.current?.querySelector('input, button').focus();
    wasChosen.current = false;
  }, [isOpen, name]);

  const open = (next) => {
    wasChosen.current = true;
    setIsOpen(next);
    setText('');
    forget();
  };
  const pick = ({ name: next, town: at, lat, lon }) => {
    const stop = { name: next, town: at, lat, lon };
    const isSame = lat === field.value.lat && lon === field.value.lon;
    // The lines of another stop do not leave here.
    settings.change((tree) => setAt(tree, path, { ...getAt(tree, path), stop, ...(isSame ? {} : { lines: [] }) }));
    open(false);
  };

  if (name && !isOpen) {
    return (
      <div ref={box}>
        <FieldGroup field={field}>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-control bg-input py-0.5 pl-3.5 pr-0.5">
            <span className="min-w-0 [overflow-wrap:anywhere]">{[name, town].filter(Boolean).join(', ')}</span>
            <Button kind="quiet" onClick={() => open(true)}>{shell.place.change}</Button>
          </div>
        </FieldGroup>
      </div>
    );
  }
  return (
    <div ref={box}>
      <Field path={`${path}/stop`} help={texts.how}>
        {(control) => <SearchLine {...{ control, text, isBusy: search?.isBusy }} onText={setText} onFind={() => find(text.trim())} />}
      </Field>
      <Hits search={search} how={texts.how} onPick={pick} />
      {!search && <Near onPick={pick} />}
      {name && <Button kind="quiet" className="mt-2" onClick={() => open(false)}>{shell.cancel}</Button>}
    </div>
  );
};

const Chip = ({ isOn, onClick, children }) => <button type="button" aria-pressed={isOn} onClick={onClick} className={`${chipClass(isOn)} max-w-full [overflow-wrap:anywhere]`}>{children}</button>;
const Chips = ({ children, ...rest }) => <div {...rest} className="flex flex-wrap gap-2">{children}</div>;

const MOST_ENDS = 2; // that stand on one button

const LinesField = ({ path }) => {
  const { modules: { departures: texts } } = useTexts();
  const { draft } = useSettings();
  const field = useField({ path: `${path}/lines`, help: texts.linesHelp });
  const { value: chosen, set } = field;
  const stop = JSON.stringify(getAt(draft, `${path}/stop`));
  const load = useCallback(async () => (await api.post('/departures/lines', { stop: JSON.parse(stop) }, { isByItself: true })).lines, [stop]);
  const { data, problem, loading } = useLoaded(load, undefined, texts.problems);
  const lines = linesOf(data ?? [], chosen);
  return (
    <FieldGroup field={field}>
      <div className="grid gap-3">
        <Chips>
          <Chip isOn={chosen.length === 0} onClick={() => set([])}>{texts.allLines}</Chip>
          {lines.map(({ id, isChosen }) => <Chip key={id} isOn={isChosen} onClick={() => set(toggleLine(chosen, id))}>{id}</Chip>)}
        </Chips>
        {loading && !data && <p className="text-small text-soft">{texts.asking}</p>}
        {problem && <p className="text-small text-amber">{problem}</p>}
        {data?.length === 0 && !problem && <p className="text-small text-soft">{texts.nothing}</p>}
        {lines.filter(({ isChosen, isWhole, ways }) => isChosen && (ways.length > 1 || !isWhole)).map(({ id, isWhole, ways }) => (
          <div key={id} role="group" aria-label={texts.directionsOf(id)}>
            <p className="mb-1.5 text-small text-soft">{texts.directionsOf(id)}</p>
            <Chips>
              <Chip isOn={isWhole} onClick={() => set(wholeLine(chosen, id))}>{texts.allDirections}</Chip>
              {ways.map(({ ends, isChosen }) => <Chip key={ends[0]} isOn={isChosen} onClick={() => set(toggleWay(chosen, id, ends))}>{ends.slice(0, MOST_ENDS).join(', ')}</Chip>)}
            </Chips>
          </div>
        ))}
      </div>
    </FieldGroup>
  );
};

export const DeparturesForm = ({ path }) => {
  const { modules: { departures: texts } } = useTexts();
  const { draft } = useSettings();
  return (
    <div className="grid gap-4">
      <StopField path={path} />
      <NumberField path={`${path}/walkMinutes`} min={0} max={60} unit={texts.minutes} help={texts.walkHelp} />
      {getAt(draft, path).stop.name && <LinesField path={path} />}
      <p className="text-small text-soft">{texts.source}</p>
    </div>
  );
};
