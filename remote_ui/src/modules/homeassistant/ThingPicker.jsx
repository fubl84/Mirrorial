/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Check, Plus } from 'lucide-react';
import { Field } from '../../ui/Field';
import { BUTTON_CLASS, chipClass } from '../../ui/styles';
import { findThings, kindsOf } from './things.js';
import { hasValue } from './tiles.js';

const AT_ONCE = 12;
const ADDED_CLASS = 'min-h-[44px] cursor-default rounded-xl px-3 text-sm text-emerald-300';

// Everything that Home Assistant knows, to find something and put it on the mirror.
//   chosenIds  the ids of the tiles
//   onAdd      (thing) -> void
export const ThingPicker = ({ things, chosenIds, onAdd }) => {
  const [text, setText] = useState('');
  const [kind, setKind] = useState('');
  const [limit, setLimit] = useState(AT_ONCE);
  const [said, setSaid] = useState('');
  const list = useRef(null);
  const found = findThings(things, text, kind);
  const search = (change) => {
    change();
    setLimit(AT_ONCE);
    setSaid('');
  };
  // The button goes away with the last ones, so the first new one gets the focus.
  const showMore = () => {
    flushSync(() => setLimit(limit + 4 * AT_ONCE));
    list.current.children[limit].querySelector('button').focus();
  };

  return (
    <div className="space-y-4">
      <Field label="Search">
        {(control) => <input {...control} type="search" autoComplete="off" placeholder="Bedroom, light, temperature…" value={text} onChange={(event) => search(() => setText(event.target.value))} />}
      </Field>
      <div role="group" aria-label="Kind of thing" className="flex flex-wrap gap-2">
        {[{ id: '', label: 'All', count: things.length }, ...kindsOf(things)].map(({ id, label, count }) => (
          <button key={id} type="button" aria-pressed={kind === id} onClick={() => search(() => setKind(id))} className={chipClass(kind === id)}>{label} ({count})</button>
        ))}
      </div>
      <p role="status" className="text-sm text-slate-400">{said || (found.length === 0 ? 'Nothing found. Try another word or another kind.' : `${found.length} found`)}</p>
      <ul ref={list} className="grid gap-2 lg:grid-cols-2">
        {found.slice(0, limit).map((thing) => {
          const isChosen = chosenIds.includes(thing.id);
          return (
            <li key={thing.id} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/70 py-2 pl-4 pr-2">
              <span className="min-w-0 text-sm">
                <span className="block break-words font-medium text-white">{thing.name}</span>
                <span className="block break-all text-xs text-slate-400">{hasValue(thing) ? `${thing.state}${thing.unit ?? ''}` : 'no value'} · {thing.id}</span>
              </span>
              <button
                type="button"
                aria-label={isChosen ? `Added: ${thing.name}` : `Add ${thing.name}`}
                aria-disabled={isChosen}
                onClick={() => {
                  if (isChosen) return;
                  onAdd(thing);
                  setSaid(`${thing.name} is the last tile now.`);
                }}
                className={`flex shrink-0 items-center gap-1 ${isChosen ? ADDED_CLASS : BUTTON_CLASS}`}
              >
                {isChosen ? <><Check size={16} aria-hidden /> Added</> : <><Plus size={16} aria-hidden /> Add</>}
              </button>
            </li>
          );
        })}
      </ul>
      {found.length > limit && <button type="button" onClick={showMore} className={BUTTON_CLASS}>Show more</button>}
    </div>
  );
};
