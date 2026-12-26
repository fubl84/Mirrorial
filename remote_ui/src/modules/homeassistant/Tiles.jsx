import { useRef, useState } from 'react';
import { mirror } from '../../app/mirror.js';
import { useStore } from '../../settings/createStore.js';
import { settings, useSettings } from '../../settings/index.js';
import { getAt, pathTo, rowsOf, setAt } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { AddButton, Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { List, Row } from '../../ui/List.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { State } from '../../ui/State.jsx';
import { Beside, OpenLink } from '../Beside.jsx';
import { SortableThings } from '../SortableThings.jsx';
import { Fields, Inside } from '../forms.jsx';
import { ThingPicker } from './ThingPicker.jsx';
import { TilePreview } from './TilePreview.jsx';
import { TileSettings } from './TileSettings.jsx';
import { addTile, hasValue, nameOf } from './tiles.js';
import { useThings } from './useThings.js';

// In front stands the tile as it hangs on the wall. Its name is small there, so it stands beside it once more.
const TileRow = ({ path, tile, thing, origin, missing, order, onRemove }) => {
  const texts = useTexts().modules.tiles;
  const id = tile.entityId;
  const name = nameOf(tile, origin);
  const about = (
    <>
      {thing !== null && name !== id && <span className="block">{name === origin ? texts.isOrigin : texts.origin(origin ?? id)}</span>}
      {thing !== undefined && !hasValue(thing) && <span className="block text-amber">{missing}</span>}
    </>
  );
  return (
    <List>
      <Row id={id} isWideLead lead={<TilePreview {...{ tile, thing, origin, missing }} isBesideName />} title={name} sub={about}>
        <Fields {...{ name, order, onRemove }}><TileSettings {...{ path, tile, origin }} /></Fields>
      </Row>
    </List>
  );
};

//   isConnected  by the values on this page. Without any tile the mirror itself says it
const Connection = ({ isConnected, isAsking }) => {
  const { modules: { open, tiles: texts } } = useTexts();
  const { answer } = useStore(mirror);
  const state = answer?.connections?.find(({ id }) => id === 'homeAssistant')?.state;
  const works = isConnected ?? ['works', 'not_asked'].includes(state);
  const isOpen = isConnected === undefined && (isAsking || !answer);
  const [is, words] = (isOpen && ['off', texts.isAsking]) || (works ? ['works', texts.isConnected] : ['problem', texts.isNotConnected]);
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <State is={is}>{words}</State>
        <OpenLink to="connections/homeAssistant">{open}</OpenLink>
      </div>
    </Card>
  );
};

export const TilesPage = ({ id, path }) => {
  const { shell, modules: { tiles: texts }, mirror: { settings: labels } } = useTexts();
  const { saved, draft } = useSettings();
  const [isAdding, setIsAdding] = useState(false);
  const newest = useRef(null);
  const list = `${path}/entityCards`;
  const tiles = getAt(draft, list);
  // Also the removed ones, because their rows have a name.
  const { thingOf, originOf, isConnected, problem, isAsking, reload } = useThings(rowsOf(getAt(saved, list), tiles).map(({ id: each }) => each));
  const missing = (thing) => {
    if (thing === undefined) return isAsking ? texts.asking : texts.noConnection;
    return thing ? texts.noValue : texts.gone;
  };
  // Somebody may have got an answer in the sheet that this page did not get.
  const closePicker = () => {
    setIsAdding(false);
    if (problem) reload();
    // It stands at the end, on a phone below the edge and under the bar for saving.
    const id = newest.current;
    newest.current = null;
    requestAnimationFrame(() => {
      const row = id && document.querySelector(`[data-thing="${CSS.escape(id)}"] h3 button`);
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: 'nearest' });
    });
  };
  const add = (thing) => {
    newest.current = thing.id;
    settings.change((tree) => setAt(tree, list, addTile(getAt(tree, list), thing)));
  };
  return (
    <div style={{ '--mirror-font': `"${draft.theme.fontFamily}"` }}>
      <Beside id={id} more={<Connection isConnected={isConnected} isAsking={isAsking} />}>
        <Card title={texts.title} className="[--grip:22px]" action={<AddButton what={labels.tile} onClick={() => setIsAdding(true)} />}>
          {tiles.length === 0 && <p className="text-soft">{texts.none}</p>}
          {problem && <div className="my-2"><Notice tone="amber" action={<Button onClick={reload}>{shell.tryAgain}</Button>}>{problem}</Notice></div>}
          <SortableThings path={list} label={texts.title} nameOf={(tile) => nameOf(tile, originOf(tile.entityId))}>
            {(tile, order, onRemove) => {
              const [thing, origin] = [thingOf(tile.entityId), originOf(tile.entityId)];
              return <TileRow path={`${list}${pathTo(tile.entityId)}`} {...{ tile, thing, origin, order, onRemove }} missing={missing(thing)} />;
            }}
          </SortableThings>
        </Card>
      </Beside>
      {isAdding && <ThingPicker title={texts.add} said={texts.search.isLast} chosenIds={tiles.map(({ entityId }) => entityId)} onAdd={add} onClose={closePicker} />}
    </div>
  );
};

export const TilesForm = ({ path }) => {
  const { modules: { tiles: texts } } = useTexts();
  const { draft } = useSettings();
  const tiles = getAt(draft, `${path}/entityCards`);
  const { originOf } = useThings(tiles.map(({ entityId }) => entityId));
  return <Inside names={tiles.map((tile) => nameOf(tile, originOf(tile.entityId)))} none={texts.none} />;
};
