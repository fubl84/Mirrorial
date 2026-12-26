import { useEffect, useRef } from 'react';
import { useTexts } from '../texts/index.js';
import { Button } from './Button.jsx';

// A text that is searched with a button, and what is found (useTextSearch.js).

const HIT_CLASS = 'block min-h-[44px] w-full rounded-control border border-control px-4 py-2 text-left font-semibold hover:bg-raised';

//   hits  [{ label, note }], the note stands at the right
export const HitList = ({ title, hits, onPick }) => (
  <div className="mt-3 grid gap-2">
    <p className="text-small text-soft">{title}</p>
    {hits.map((hit) => (
      <button key={hit.label} type="button" onClick={() => onPick(hit)} className={HIT_CLASS}>
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 [overflow-wrap:anywhere]">{hit.label}</span>
          {hit.note && <span className="shrink-0 text-small font-normal text-soft">{hit.note}</span>}
        </span>
      </button>
    ))}
  </div>
);

//   how  what helps when there are none
export const Hits = ({ search, how, onPick }) => {
  const { shell } = useTexts();
  const box = useRef(null);
  // In a sheet they would be below the edge.
  useEffect(() => { if (search && !search.isBusy) box.current?.scrollIntoView({ block: 'nearest' }); }, [search]);
  if (!search || search.isBusy) return null;
  return (
    <div ref={box}>
      {search.problem && <p className="mt-3 text-small text-amber">{search.problem}</p>}
      {search.hits?.length === 0 && <p className="mt-3 text-small text-amber">{shell.place.notFound(search.text)} {how}</p>}
      {search.hits?.length > 0 && <HitList title={shell.place.choose} hits={search.hits} onPick={onPick} />}
    </div>
  );
};

export const SearchLine = ({ control, text, onText, onFind, isBusy, canSearch = true }) => {
  const { shell } = useTexts();
  return (
    <span className="flex gap-2.5">
      <input
        {...control}
        type="text"
        autoComplete="off"
        value={text}
        onChange={(event) => onText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          if (canSearch) onFind();
        }}
      />
      {canSearch && <Button className="shrink-0" isWaiting={isBusy || !text.trim()} onClick={onFind}>{isBusy ? shell.place.searching : shell.place.search}</Button>}
    </span>
  );
};
