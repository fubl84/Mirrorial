import { useEffect, useId, useRef, useState } from 'react';
import { BUTTON_CLASS, FIELD_CLASS, HELP_CLASS, LABEL_CLASS, QUIET_BUTTON_CLASS, chipClass } from './styles';
import { findPlaces, problemOf } from '../pages/brief/briefApi';

const HIT_CLASS = 'block min-h-[44px] w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-left text-sm text-white outline-none transition hover:border-slate-500 focus-visible:ring-2 focus-visible:ring-[#ff8bbf]';

// One place: a saved one, a hit of the search, or the text as it was typed.
//   value      the name of the chosen place, '' = none
//   savedPlaces, onPickSaved   leave them out where only the search makes sense
//   canSearch  false in the privacy mode in which nothing is looked up
//   onPick     (hit of the search) or ({ typed }) -> void
//   onText     (text) -> void, what stands in the field and is no place yet
export const PlaceField = ({ label, help, value, savedPlaces = [], canSearch, onPickSaved, onPick, onClear, onText }) => {
  const id = useId();
  const [text, setText] = useState('');
  const write = (next) => {
    setText(next);
    onText?.(next.trim());
  };
  const [search, setSearch] = useState(null); // { text, hits } | { text, problem } | { text, isBusy }

  const results = useRef(null);
  // In a sheet the hits would be below the edge.
  useEffect(() => {
    if (search && !search.isBusy) results.current?.scrollIntoView({ block: 'nearest' });
  }, [search]);

  const find = async () => {
    const wanted = text.trim();
    if (!wanted) return;
    setSearch({ text: wanted, isBusy: true });
    try {
      setSearch({ text: wanted, hits: await findPlaces(wanted) });
    } catch (error) {
      setSearch({ text: wanted, problem: problemOf(error) });
    }
  };
  const pick = (choose) => {
    choose();
    write('');
    setSearch(null);
  };

  if (value) {
    return (
      <div>
        <div className={LABEL_CLASS}>{label}</div>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-950/70 px-4 py-2">
          <span className="min-w-0 break-words text-sm text-white">{value}</span>
          <button type="button" onClick={onClear} className={`shrink-0 ${QUIET_BUTTON_CLASS}`}>Change place</button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>{label}</label>
      {savedPlaces.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {savedPlaces.map((place) => (
            <button key={place.id} type="button" onClick={() => pick(() => onPickSaved(place))} className={chipClass(false)}>{place.name}</button>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          autoComplete="off"
          value={text}
          aria-describedby={`${id}-help`}
          onChange={(event) => write(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              if (canSearch) find();
            }
          }}
          className={FIELD_CLASS}
        />
        {canSearch && (
          <button type="button" onClick={find} disabled={!text.trim() || search?.isBusy} className={`shrink-0 ${BUTTON_CLASS}`}>
            {search?.isBusy ? 'Searching…' : 'Search'}
          </button>
        )}
      </div>
      <div id={`${id}-help`} className={HELP_CLASS}>
        {help}{!canSearch && ' The search is off, because of the privacy mode "Local only".'}
      </div>
      <div ref={results} role="status" className="scroll-m-4 space-y-2 empty:hidden [&:not(:empty)]:mt-3">
        {search?.problem && <p className="text-sm text-amber-300">{search.problem}</p>}
        {search?.hits?.length === 0 && (
          <p className="text-sm text-amber-300">
            Nothing found for "{search.text}". For an address, write the street with the house number and the town, for example Osterstraße 20, Hamburg.
          </p>
        )}
        {search?.hits?.length > 0 && <p className="text-sm text-slate-300">Choose one of these:</p>}
        {search?.hits?.map((hit) => (
          <button key={hit.label} type="button" onClick={() => pick(() => onPick(hit))} className={HIT_CLASS}>{hit.label}</button>
        ))}
      </div>
      {text.trim() && !search?.isBusy && (search?.hits?.length === 0 || search?.problem || !canSearch) && (
        <button type="button" onClick={() => pick(() => onPick({ typed: text.trim() }))} className={`mt-2 ${BUTTON_CLASS}`}>Use "{text.trim()}" as it is</button>
      )}
    </div>
  );
};
