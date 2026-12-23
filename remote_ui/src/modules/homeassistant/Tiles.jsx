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
import { Fields, Inside } from '../forms.jsx';
import { ThingPicker } from './ThingPicker.jsx';
import { TilePreview } from './TilePreview.jsx';
import { TileSettings } from './TileSettings.jsx';
import { addTile, hasValue, nameOf } from './tiles.js';
import { useThings } from './useThings.js';

// As <Row> of ui/List.jsx, but in front stands the tile as it hangs on the wall. Its name is small there, so it stands beside it
// once more.
const TileRow = ({ id, tile, thing, origin, missing, isBesideGrip, onRemove, children }) => {
  const texts = useTexts().modules.tiles;
  const address = useAddressOf(id);
  const panelId = useId();
  const heading = useRef(null);
  const { address: current, wanted } = useStore(route);
  const isAimed = current === address;
  const isChanged = useIsChangedAt(address);
  const [isOpen, setIsOpen] = useState(isAimed);
  const name = nameOf(tile, origin);

  useEffect(() => { if (isAimed) setIsOpen(true); }, [isAimed, wanted]);
  // A link to the tile, not to a field in it. The field has already taken the focus.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (isAimed && !wanted) heading.current.querySelector('button').focus(); }, [isAimed]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
        <TilePreview {...{ tile, thing, origin, missing }} />
        <div className="flex min-w-0 flex-1 basis-56 flex-wrap items-center gap-1">
          <div className="min-w-0 flex-1 basis-36">
            <p className="font-semibold leading-snug">{name}</p>
            {thing !== null && name !== id && <p className="text-small text-soft">{name === origin ? texts.isOrigin : texts.origin(origin ?? id)}</p>}
            {thing !== undefined && !hasValue(thing) && <p className="text-small text-amber">{missing}</p>}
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
      {isOpen && <div id={panelId} className="pb-5 pt-2"><PlaceContext.Provider value={address}><Fields isBesideGrip={isBesideGrip}>{children}</Fields></PlaceContext.Provider></div>}
    </>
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
        <a href={hrefOf('connections/homeAssistant')} className="-mx-1 inline-flex min-h-[44px] items-center rounded-lg px-1 font-semibold text-pink">{open}</a>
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
  const { thingOf, originOf, isConnected, problem, isAsking, reload } = useThings(rowsOf(getAt(saved, list), tiles).map(({ id: each }) => each));
  const missing = (thing) => {
    if (thing === undefined) return isAsking ? texts.asking : texts.noConnection;
    return thing ? texts.noValue : texts.gone;
  };
  // Somebody may have got an answer in the sheet that this page did not get.
  const closePicker = () => {
    setIsAdding(false);
    if (problem) reload();
  };
  return (
    <div style={{ '--mirror-font': `"${draft.theme.fontFamily}"` }}>
      <Beside id={id} more={<Connection isConnected={isConnected} isAsking={isAsking} />}>
        <ListCard title={texts.title} action={<Button icon={Plus} onClick={() => setIsAdding(true)}>{texts.add}</Button>}>
          {tiles.length === 0 && <p className="text-soft">{texts.none}</p>}
          {problem && <div className="my-2"><Notice tone="amber" action={<Button onClick={reload}>{shell.tryAgain}</Button>}>{problem}</Notice></div>}
          <SortableThings path={list} label={texts.title} nameOf={(tile) => nameOf(tile, originOf(tile.entityId))}>
            {(tile, order, onRemove) => {
              const [thing, origin] = [thingOf(tile.entityId), originOf(tile.entityId)];
              return (
                <TileRow id={tile.entityId} {...{ tile, thing, origin, onRemove }} missing={missing(thing)} isBesideGrip={order.count > 1}>
                  <TileSettings path={`${list}${pathTo(tile.entityId)}`} {...{ tile, origin, order }} />
                </TileRow>
              );
            }}
          </SortableThings>
        </ListCard>
      </Beside>
      {isAdding && <ThingPicker chosenIds={tiles.map(({ entityId }) => entityId)} onAdd={(thing) => settings.change((tree) => setAt(tree, list, addTile(getAt(tree, list), thing)))} onClose={closePicker} />}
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
