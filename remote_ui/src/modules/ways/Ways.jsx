import { useState } from 'react';
import { Bike, Car, Footprints, Plus, TrainFront } from 'lucide-react';
import { settings, useSettings } from '../../settings/index.js';
import { getAt, newId, pathTo, setAt } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { Card, FieldPair } from '../../ui/Card.jsx';
import { IconTile } from '../../ui/Lead.jsx';
import { List, Row } from '../../ui/List.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { MoveButtons } from '../../ui/SortableList.jsx';
import { ChoiceField, SwitchField, TextField } from '../../ui/fields.jsx';
import { Beside, ListCard } from '../Beside.jsx';
import { SortableThings } from '../SortableThings.jsx';
import { Fields, Inside } from '../forms.jsx';
import { PlaceChoice } from './PlaceChoice.jsx';
import { useWayTimes } from './useWayTimes.js';
import { endOf, isChosen, nameOfEnd, nameOfWay, newWay, placesIn, problemOfWay, usualMode, withEnd } from './ways.js';

const ICONS = { car: Car, bike: Bike, walk: Footprints, public_transport: TrainFront };

const useWays = (path) => {
  const texts = useTexts();
  const { draft } = useSettings();
  const places = placesIn(draft, texts);
  return { ways: getAt(draft, `${path}/items`), places, nameOf: (way) => nameOfWay(way, places, texts) };
};

const Way = ({ path, way, name, places, time, order, onRemove }) => {
  const texts = useTexts();
  const { ways: words } = texts.modules;
  const [from, to] = [endOf(way, 'from'), endOf(way, 'to')];
  const problem = way.enabled && time ? problemOfWay(way, time, places, texts) : null;
  const isEstimate = time?.status === 'estimated';
  const minutes = () => {
    if (!way.enabled) return words.hidden;
    if (!time) return words.asking;
    return time.durationMinutes === null ? '' : (isEstimate ? words.about : words.minutes)(time.durationMinutes);
  };
  const setEnd = (side) => (end) => settings.change((tree) => setAt(tree, path, withEnd(getAt(tree, path), side, end)));
  return (
    <List>
      <Row
        id={way.id}
        lead={<IconTile icon={ICONS[way.mode]} />}
        title={name}
        sub={problem?.text ?? words.line(nameOfEnd(from, places, texts), nameOfEnd(to, places, texts), words.by[way.mode])}
        isAmber={Boolean(problem)}
        state={<span className="text-soft">{minutes()}</span>}
      >
        <Fields>
          {problem && <Notice tone="amber" action={problem.page && <Button to={problem.page}>{problem.button}</Button>}>{problem.text}</Notice>}
          {isEstimate && !problem && <Notice action={<Button to="connections">{texts.modules.open}</Button>}>{words.estimate}</Notice>}
          <FieldPair>
            <PlaceChoice side="from" path={`${path}/originType`} end={from} places={places} onChange={setEnd('from')} />
            <PlaceChoice side="to" path={`${path}/destinationType`} end={to} places={places} onChange={setEnd('to')} />
          </FieldPair>
          <ChoiceField path={`${path}/mode`} />
          <TextField path={`${path}/label`} help={words.emptyName} placeholder={nameOfEnd(to, places, texts)} />
          <SwitchField path={`${path}/enabled`} />
          <div className="flex flex-wrap justify-between gap-2">
            {order.count > 1 ? <MoveButtons {...order} /> : <span />}
            <Button kind="danger" onClick={onRemove}>{texts.shell.remove}</Button>
          </div>
        </Fields>
      </Row>
    </List>
  );
};

const NewWay = ({ places, onAdd, onClose }) => {
  const texts = useTexts();
  const { ways: words } = texts.modules;
  const { draft } = useSettings();
  const [from, setFrom] = useState({ type: 'home' });
  const [to, setTo] = useState(null);
  const [mode, setMode] = useState(null);
  const by = mode ?? usualMode(draft, to ?? {});
  return (
    <Sheet
      title={words.add}
      isTouched={Boolean(to)}
      onClose={onClose}
      footer={(
        <>
          <Button kind="quiet" onClick={onClose}>{texts.shell.cancel}</Button>
          <Button kind="main" isWaiting={!isChosen(from) || !isChosen(to)} onClick={() => onAdd(newWay(newId('travel_route'), { from, to, mode: by }))}>{words.addIt}</Button>
        </>
      )}
    >
      <PlaceChoice side="to" label={words.where} help={words.known} end={to} places={places} onChange={setTo} />
      <PlaceChoice side="from" label={texts.mirror.settings.from} end={from} places={places} onChange={setFrom} />
      <ChoiceField label={texts.mirror.settings.travelBy} options={texts.mirror.choices.travelBy} value={by} onChange={setMode} />
    </Sheet>
  );
};

export const WaysPage = ({ id, path }) => {
  const { shell, modules: { ways: words, open } } = useTexts();
  const { ways, places, nameOf } = useWays(path);
  const { timeOf, problem, reload } = useWayTimes(ways);
  const [isAdding, setIsAdding] = useState(false);
  const list = `${path}/items`;
  const add = (way) => {
    settings.change((tree) => setAt(tree, `${list}${pathTo(way.id)}`, way));
    announce(shell.changes.added(nameOf(way)));
    setIsAdding(false);
  };
  return (
    <Beside id={id} more={<Card title={words.source} action={<Button to="connections">{open}</Button>}><p className="text-small text-soft">{words.sourceText}</p></Card>}>
      <ListCard title={words.title} action={<Button icon={Plus} onClick={() => setIsAdding(true)}>{words.add}</Button>}>
        {ways.length === 0 && <p className="text-soft">{words.none}</p>}
        {problem && <div className="my-2"><Notice tone="amber" action={<Button onClick={reload}>{shell.tryAgain}</Button>}>{problem}</Notice></div>}
        <SortableThings path={list} label={words.title} nameOf={nameOf}>
          {(way, order, onRemove) => <Way path={`${list}${pathTo(way.id)}`} {...{ way, name: nameOf(way), places, time: timeOf(way), order, onRemove }} />}
        </SortableThings>
      </ListCard>
      {isAdding && <NewWay places={places} onAdd={add} onClose={() => setIsAdding(false)} />}
    </Beside>
  );
};

export const WaysForm = ({ path }) => {
  const { modules: { ways: words } } = useTexts();
  const { ways, nameOf } = useWays(path);
  return <Inside names={ways.map(nameOf)} none={words.none} />;
};
