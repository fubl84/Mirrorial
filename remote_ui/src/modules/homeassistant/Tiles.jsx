import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { mirror } from '../../app/mirror.js';
import { hrefOf, route } from '../../app/route.js';
import { useStore } from '../../settings/createStore.js';
import { settings, useIsChangedAt, useSettings } from '../../settings/index.js';
import { getAt, pathTo, rowsOf, setAt } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { Button, IconButton } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { NotSaved } from '../../ui/Field.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { State } from '../../ui/State.jsx';
import { PlaceContext, useAddressOf } from '../../ui/place.js';
import { Beside, ListCard } from '../Beside.jsx';
import { SortableThings } from '../SortableThings.jsx';
import { Inside } from '../forms.jsx';
import { ThingPicker } from './ThingPicker.jsx';
import { TilePreview } from './TilePreview.jsx';
import { TileSettings } from './TileSettings.jsx';
import { addTile, nameOf } from './tiles.js';
import { useThings } from './useThings.js';

// As <Row> of ui/List.jsx, but its title is the tile itself.
const TileRow = ({ id, tile, thing, missing, onRemove, children }) => {
  const texts = useTexts().modules.tiles;
  const address = useAddressOf(id);
  const panelId = useId();
  const heading = useRef(null);
  const { address: current, wanted } = useStore(route);
  const isAimed = current === address;
  const isChanged = useIsChangedAt(address);
  const [isOpen, setIsOpen] = useState(isAimed);
  const name = nameOf(tile, thing);

  useEffect(() => { if (isAimed) setIsOpen(true); }, [isAimed, wanted]);
  // A link to the tile, not to a field in it. The field has already taken the focus.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (isAimed && !wanted) heading.current.querySelector('button').focus(); }, [isAimed]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
        <TilePreview tile={tile} thing={thing} missing={missing} />
        <div className="flex min-w-0 flex-1 basis-56 flex-wrap items-center gap-1">
          <div className="min-w-0 flex-1 basis-36 text-small">
            <p className={thing === null ? 'text-amber' : 'text-soft'}>{thing === null ? texts.gone : texts.origin(thing?.name ?? id)}</p>
            {isChanged && <NotSaved />}
          </div>
          <div className="ml-auto flex items-center gap-1">
            <h3 ref={heading}>
              <Button kind="quiet" aria-expanded={isOpen} aria-controls={isOpen ? panelId : undefined} aria-label={texts.changeIt(name)} onClick={() => setIsOpen(!isOpen)}>
                <span className="hidden lg:inline">{texts.change}</span>
                <ChevronDown size={20} aria-hidden className={`shrink-0 transition ${isOpen ? 'rotate-180' : ''}`} />
              </Button>
            </h3>
            <IconButton icon={Trash2} label={texts.removeIt(name)} onClick={onRemove} />
          </div>
        </div>
      </div>
      {isOpen && <div id={panelId} className="grid grid-cols-1 gap-4 pb-5 pt-2"><PlaceContext.Provider value={address}>{children}</PlaceContext.Provider></div>}
    </>
  );
};

//   isConnected  by the values on this page. Without any tile the mirror itself says it
const Connection = ({ isConnected, isAsking }) => {
  const { modules: { open, tiles: texts } } = useTexts();
  const { answer } = useStore(mirror);
  const works = isConnected ?? answer?.connections?.find(({ id }) => id === 'homeAssistant')?.state === 'works';
  const [is, words] = (isConnected === undefined && isAsking && ['off', texts.isAsking]) || (works ? ['works', texts.isConnected] : ['problem', texts.isNotConnected]);
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <State is={is}>{words}</State>
        <a href={hrefOf('connections/homeAssistant')} className="inline-flex min-h-[44px] items-center rounded-lg px-1 font-semibold text-pink">{open}</a>
      </div>
    </Card>
  );
};

export const TilesPage = ({ id, path }) => {
  const { shell, modules: { tiles: texts } } = useTexts();
  const { saved, draft } = useSettings();
  const [isAdding, setIsAdding] = useState(false);
  const list = `${path}/entityCards`;
  const tiles = getAt(draft, list);
  // Also the removed ones, because their rows have a name.
  const { thingOf, isConnected, problem, isAsking, reload } = useThings(rowsOf(getAt(saved, list), tiles).map(({ id: each }) => each));
  const missing = (thing) => {
    if (thing === undefined) return isAsking ? texts.asking : texts.noConnection;
    return thing ? texts.noValue : texts.gone;
  };
  return (
    <div style={{ '--mirror-font': `"${draft.theme.fontFamily}"` }}>
      <Beside id={id} more={<Connection isConnected={isConnected} isAsking={isAsking} />}>
        <ListCard title={texts.title} action={<Button icon={Plus} onClick={() => setIsAdding(true)}>{texts.add}</Button>}>
          {tiles.length === 0 && <p className="text-soft">{texts.none}</p>}
          {problem && <div className="my-2"><Notice tone="amber" action={<Button onClick={reload}>{shell.tryAgain}</Button>}>{problem}</Notice></div>}
          <SortableThings path={list} label={texts.title} nameOf={(tile) => nameOf(tile, thingOf(tile.entityId))}>
            {(tile, order, onRemove) => {
              const thing = thingOf(tile.entityId);
              return (
                <TileRow id={tile.entityId} {...{ tile, thing, onRemove }} missing={missing(thing)}>
                  <TileSettings path={`${list}${pathTo(tile.entityId)}`} {...{ tile, thing, order }} />
                </TileRow>
              );
            }}
          </SortableThings>
        </ListCard>
      </Beside>
      {isAdding && <ThingPicker chosenIds={tiles.map(({ entityId }) => entityId)} onAdd={(thing) => settings.change((tree) => setAt(tree, list, addTile(getAt(tree, list), thing)))} onClose={() => setIsAdding(false)} />}
    </div>
  );
};

export const TilesForm = ({ path }) => {
  const { modules: { tiles: texts } } = useTexts();
  const { draft } = useSettings();
  const tiles = getAt(draft, `${path}/entityCards`);
  const { thingOf } = useThings(tiles.map(({ entityId }) => entityId));
  return <Inside names={tiles.map((tile) => nameOf(tile, thingOf(tile.entityId)))} none={texts.none} />;
};
