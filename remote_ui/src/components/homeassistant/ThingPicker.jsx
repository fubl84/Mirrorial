import { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { Field } from '../Field';
import { BUTTON_CLASS, chipClass } from '../styles';
import { findThings, kindsOf } from './things.js';
import { hasValue } from './tiles.js';

const AT_ONCE = 12;

// Everything that Home Assistant knows, to find something and put it on the mirror.
//   chosenIds  the ids of the tiles
//   onAdd      (thing) -> void
export const ThingPicker = ({ things, chosenIds, onAdd }) => {
  const [text, setText] = useState('');
  const [kind, setKind] = useState('');
  const [limit, setLimit] = useState(AT_ONCE);
  const [said, setSaid] = useState('');
  const found = findThings(things, text, kind);
  const search = (change) => {
    change();
    setLimit(AT_ONCE);
    setSaid('');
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
      <ul className="grid gap-2 lg:grid-cols-2">
        {found.slice(0, limit).map((thing) => {
          const isChosen = chosenIds.includes(thing.id);
          return (
            <li key={thing.id} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/70 py-2 pl-4 pr-2">
              <span className="min-w-0 text-sm">
                <span className="block break-words font-medium text-white">{thing.name}</span>
                <span className="block break-all text-xs text-slate-400">{hasValue(thing) ? `${thing.state}${thing.unit ?? ''}` : 'no value'} · {thing.id}</span>
              </span>
              {isChosen
                ? <span className="flex min-h-[44px] shrink-0 items-center gap-1 px-3 text-sm text-emerald-300"><Check size={16} aria-hidden /> Added</span>
                : (
                  <button
                    type="button"
                    aria-label={`Add ${thing.name}`}
                    onClick={() => {
                      onAdd(thing);
                      setSaid(`${thing.name} is the last tile now.`);
                    }}
                    className={`flex shrink-0 items-center gap-1 ${BUTTON_CLASS}`}
                  >
                    <Plus size={16} aria-hidden /> Add
                  </button>
                )}
            </li>
          );
        })}
      </ul>
      {found.length > limit && <button type="button" onClick={() => setLimit(limit + 4 * AT_ONCE)} className={BUTTON_CLASS}>Show more</button>}
    </div>
  );
};
