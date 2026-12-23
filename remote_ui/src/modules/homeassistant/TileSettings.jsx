/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Field } from '../../ui/Field';
import { BUTTON_CLASS } from '../../ui/styles';
import { Choices } from './Choices';
import { TileIcon, TilePreview } from './TilePreview';
import { GOOD_COLORS } from './tileColors.js';
import { TILE_ICONS } from './tileIcons.js';
import { MAX_NAME, SIZES, bothStates, isOnOff } from './tiles.js';

const ICONS = [
  { id: 'auto', label: 'Automatic' },
  ...Object.entries(TILE_ICONS).filter(([id]) => id !== 'wind').map(([id, { label, path }]) => ({ id, label, content: <TileIcon path={path} size={22} /> })),
];
const COLORS = [
  { id: '', label: 'Standard' },
  ...GOOD_COLORS.map(({ id, label }) => ({ id, label, content: <span aria-hidden className="h-6 w-6 rounded-full" style={{ background: id }} /> })),
];

const OwnColor = ({ color, onChange }) => {
  const isOwn = Boolean(color) && !GOOD_COLORS.some(({ id }) => id === color);
  return (
    <label className={`flex h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-semibold focus-within:ring-2 focus-within:ring-[#ff8bbf] focus-within:ring-offset-2 focus-within:ring-offset-slate-900 ${isOwn ? 'border-[#ff8bbf] bg-[#ff8bbf]/20 text-white' : 'border-slate-700 bg-slate-800 text-slate-200 hover:border-slate-500'}`}>
      <input type="color" value={color || '#888888'} onChange={(event) => onChange(event.target.value)} className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0 outline-none" />
      Another colour
    </label>
  );
};

// Everything about one tile. Each change is on its preview at once.
//   thing     what Home Assistant says about it, or nothing
//   onChange  ({ name?, color?, icon?, displayType? }) -> void
//   onMove    (place, button) -> void
export const TileSettings = ({ tile, thing, index, count, onChange, onMove }) => (
  <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-4">
    <Field
      label="Name on the mirror"
      help={thing && thing.name !== tile.entityId ? `Leave it empty for “${thing.name}”, the name from Home Assistant.` : 'Leave it empty for the name from Home Assistant.'}
    >
      {(control) => (
        <input {...control} type="text" autoComplete="off" maxLength={MAX_NAME} placeholder={thing?.name ?? ''} value={tile.name} onChange={(event) => onChange({ name: event.target.value })} />
      )}
    </Field>
    <Choices legend="Colour" options={COLORS} value={tile.color} onChange={(color) => onChange({ color })}>
      <OwnColor color={tile.color} onChange={(color) => onChange({ color })} />
    </Choices>
    {isOnOff(tile.entityId) && (
      <div className="flex flex-wrap gap-3">
        {bothStates(tile.entityId).map((state) => (
          <figure key={state} className="flex items-center gap-3 rounded-2xl bg-black p-3">
            <TilePreview tile={{ ...tile, displayType: 'small' }} thing={{ id: tile.entityId, domain: tile.entityId.split('.')[0], name: thing?.name ?? tile.entityId, state }} />
            <figcaption className="pr-1 text-sm text-slate-300">When {state}</figcaption>
          </figure>
        ))}
      </div>
    )}
    <Choices legend="Size" options={SIZES} value={tile.displayType} onChange={(displayType) => onChange({ displayType })} />
    <Choices legend="Icon" options={ICONS} value={tile.icon === 'wind' ? 'fan' : tile.icon} onChange={(icon) => onChange({ icon })} />
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={index === 0} onClick={(event) => onMove(index - 1, event.currentTarget)} className={`flex items-center gap-2 ${BUTTON_CLASS}`}><ArrowUp size={18} aria-hidden /> Move up</button>
      <button type="button" disabled={index === count - 1} onClick={(event) => onMove(index + 1, event.currentTarget)} className={`flex items-center gap-2 ${BUTTON_CLASS}`}><ArrowDown size={18} aria-hidden /> Move down</button>
    </div>
  </div>
);
