/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, GripVertical, Trash2 } from 'lucide-react';
import { BUTTON_CLASS, ICON_BUTTON_CLASS } from '../../ui/styles';
import { TilePreview } from './TilePreview';
import { TileSettings } from './TileSettings';
import { changeTile, moveTile, nameOf, removeTile, restoreTile } from './tiles.js';
import { useReorder } from '../../ui/useReorder';

const Origin = ({ tile, thing, isMissing }) => (
  <span className="block min-w-0 text-sm">
    {isMissing && <span className="block font-medium text-amber-300">Not in Home Assistant any more</span>}
    {thing && <span className="block break-words text-slate-300">{thing.name}</span>}
    <span className="block break-all text-xs text-slate-400">{tile.entityId}</span>
  </span>
);

// The tiles in the order of the mirror, each as it looks there.
//   tiles     the entries of the settings
//   things    Map of id -> what Home Assistant says, or null while that is not known
//   missing   (tile) -> why a tile has no value
//   onChange  (tiles => tiles) -> void
export const TileList = ({ tiles, things, missing, onChange }) => {
  const [openId, setOpenId] = useState(null);
  const [removed, setRemoved] = useState(null); // { tile, index, name }
  const [said, setSaid] = useState('');
  const undoButton = useRef(null);
  const hintId = useId();

  const nameFor = (entityId) => nameOf(tiles.find((tile) => tile.entityId === entityId), things?.get(entityId));
  const move = (entityId, place) => {
    onChange((current) => moveTile(current, entityId, place));
    setSaid(`${nameFor(entityId)} is number ${place + 1} of ${tiles.length} now.`);
  };
  const { listRef, gripOf, styleOf, dragged, keepFocus } = useReorder({ ids: tiles.map(({ entityId }) => entityId), onMove: move });

  const remove = (tile, index) => {
    onChange((current) => removeTile(current, tile.entityId));
    setRemoved({ tile, index, name: nameFor(tile.entityId) });
    setSaid('');
  };
  const undo = () => {
    keepFocus(removed.tile.entityId);
    onChange((current) => restoreTile(current, removed.tile, removed.index));
    setSaid(`${removed.name} is back.`);
    setRemoved(null);
  };
  useEffect(() => { if (removed) undoButton.current?.focus({ preventScroll: true }); }, [removed]);
  // The changes can also be discarded in the bar for saving. Then the tile is back already.
  const canUndo = removed && !tiles.some(({ entityId }) => entityId === removed.tile.entityId);

  return (
    <div className="space-y-3">
      <p role="status" className="sr-only">{said}</p>
      {canUndo && (
        <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-700 bg-slate-800 py-2 pl-4 pr-2 text-sm text-slate-200">
          <span role="status">“{removed.name}” is removed.</span>
          <button ref={undoButton} type="button" onClick={undo} className={BUTTON_CLASS}>Undo</button>
        </div>
      )}
      {tiles.length > 1 && (
        <p id={hintId} className="text-sm text-slate-400">Drag a tile by its grip to change the order. With the keyboard, go to the grip and use the arrow keys.</p>
      )}
      {tiles.length === 0
        ? <p className="rounded-2xl border border-dashed border-slate-700 p-5 text-sm text-slate-300">No tiles yet. Add the first one below.</p>
        : (
          <ol ref={listRef} className="space-y-2 rounded-2xl border border-slate-800 bg-black p-2 sm:p-3">
            {tiles.map((tile, index) => {
              const { entityId } = tile;
              const thing = things?.get(entityId);
              const name = nameOf(tile, thing);
              const isOpen = openId === entityId;
              const panelId = `${hintId}-${entityId}`;
              return (
                <li key={entityId} style={styleOf(entityId)} className={`space-y-2 rounded-2xl p-1 ${dragged === entityId ? 'bg-slate-800 shadow-2xl shadow-black' : ''}`}>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <button
                      type="button"
                      {...gripOf(entityId)}
                      aria-label={`Move ${name}, number ${index + 1} of ${tiles.length}`}
                      aria-describedby={hintId}
                      className={`${ICON_BUTTON_CLASS} ${dragged === entityId ? 'cursor-grabbing' : 'cursor-grab'} select-none`}
                    >
                      <GripVertical size={20} aria-hidden />
                    </button>
                    <TilePreview tile={tile} thing={thing} missing={missing(tile)} />
                    <span className="order-last w-full pl-[52px] sm:order-none sm:w-auto sm:flex-1 sm:pl-2">
                      <Origin tile={tile} thing={thing} isMissing={Boolean(things) && !thing} />
                    </span>
                    <span className="ml-auto flex">
                      <button
                        type="button"
                        onClick={() => setOpenId(isOpen ? null : entityId)}
                        aria-expanded={isOpen}
                        aria-controls={isOpen ? panelId : undefined}
                        aria-label={`Change ${name}`}
                        className={`${ICON_BUTTON_CLASS} sm:w-auto sm:gap-2 sm:px-3 sm:text-sm sm:font-semibold`}
                      >
                        <span aria-hidden className="hidden sm:inline">Change</span>
                        <ChevronDown size={20} aria-hidden className={`transition ${isOpen ? 'rotate-180' : ''}`} />
                      </button>
                      <button type="button" onClick={() => remove(tile, index)} aria-label={`Remove ${name}`} title="Remove" className={ICON_BUTTON_CLASS}><Trash2 size={18} aria-hidden /></button>
                    </span>
                  </div>
                  {isOpen && (
                    <div id={panelId}>
                      <TileSettings
                        tile={tile}
                        thing={thing}
                        index={index}
                        count={tiles.length}
                        onChange={(changes) => onChange((current) => changeTile(current, entityId, changes))}
                        onMove={(place, button) => {
                          keepFocus(entityId, button);
                          move(entityId, place);
                        }}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
    </div>
  );
};
