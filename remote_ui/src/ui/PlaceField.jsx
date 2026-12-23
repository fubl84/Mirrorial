import { useEffect, useRef, useState } from 'react';
import { api } from '../app/api.js';
import { problemOf } from '../app/problem.js';
import { settings, useSettings } from '../settings/index.js';
import { getAt, setAt } from '../settings/paths.js';
import { useTexts } from '../texts/index.js';
import { announce } from './announce.js';
import { Button } from './Button.jsx';
import { Field } from './Field.jsx';
import { chipClass } from './styles.js';

const HIT_CLASS = 'block min-h-[44px] w-full rounded-control border border-control px-4 py-2 text-left font-semibold hover:bg-raised';

// Asks the mirror for places. The person chooses one, because the first hit is often in another town.
const useSearch = (isTown) => {
  const { shell } = useTexts();
  const [search, setSearch] = useState(null); // { text, hits } | { text, problem } | { text, isBusy }
  const find = async (text) => {
    if (!text || search?.isBusy) return;
    setSearch({ text, isBusy: true });
    try {
      const { places } = await api.get('/brief/places', { params: { q: text, for: isTown ? 'weather' : undefined } });
      setSearch({ text, hits: places });
      announce(places.length ? shell.place.found(places.length) : shell.place.notFound(text));
    } catch (error) {
      setSearch({ text, problem: problemOf(error) });
      announce(problemOf(error));
    }
  };
  return { search, find, forget: () => setSearch(null) };
};

const Hits = ({ search, how, onPick }) => {
  const { shell } = useTexts();
  const box = useRef(null);
  // In a sheet they would be below the edge.
  useEffect(() => { if (search && !search.isBusy) box.current?.scrollIntoView({ block: 'nearest' }); }, [search]);
  if (!search || search.isBusy) return null;
  return (
    <div ref={box} className="mt-3 grid gap-2">
      {search.problem && <p className="text-small text-amber">{search.problem}</p>}
      {search.hits?.length === 0 && <p className="text-small text-amber">{shell.place.notFound(search.text)} {how}</p>}
      {search.hits?.length > 0 && <p className="text-small text-soft">{shell.place.choose}</p>}
      {search.hits?.map((hit) => <button key={hit.label} type="button" onClick={() => onPick(hit)} className={HIT_CLASS}>{hit.label}</button>)}
    </div>
  );
};

const SearchLine = ({ control, text, onText, onFind, isBusy, canSearch = true }) => {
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

// Nothing about an address may leave the house in this mode. The town of the weather may: its service gets it anyway.
const useMaySearch = (isTown) => useSettings().draft?.services?.llm?.privacyMode !== 'local-only' || isTown;

const spotOf = (place, address) => (place?.address === address ? place.location : null);

const AddressField = ({ path, ...props }) => {
  const { shell } = useTexts();
  const { saved, draft } = useSettings();
  const { search, find, forget } = useSearch(false);
  const canSearch = useMaySearch(false);
  const { address = '', location } = getAt(draft, path) ?? {};
  const write = (next, spot) => settings.change((tree) => setAt(setAt(tree, `${path}/address`, next), `${path}/location`, spot));
  // An address without a spot stays as it is typed. The spot comes back with the address of before.
  const notes = [props.help, !canSearch && shell.place.searchIsOff, address.trim() && !location && shell.place.notOnMap].filter(Boolean).join(' ');
  return (
    <Field {...props} path={`${path}/address`} help={notes || undefined}>
      {(control) => (
        <>
          <SearchLine {...{ control, canSearch, text: address, isBusy: search?.isBusy }} onFind={() => find(address.trim())} onText={(text) => write(text, spotOf(getAt(saved, path), text))} />
          <Hits
            search={search}
            how={shell.place.howAddress}
            onPick={(hit) => {
              write(hit.address, hit);
              forget();
              document.getElementById(control.id).focus();
            }}
          />
        </>
      )}
    </Field>
  );
};

const TownField = ({ path, ...props }) => {
  const { shell } = useTexts();
  const { draft } = useSettings();
  const [typed, setTyped] = useState(null);
  const { search, find, forget } = useSearch(true);
  const { location = '' } = getAt(draft, path) ?? {};
  const text = typed ?? location;
  // A name alone would show the weather of the old place under the new name. So only a place from the list counts.
  const isOpen = typed !== null && typed.trim() !== location;
  return (
    <Field {...props} path={`${path}/location`} help={isOpen ? shell.place.notChosen : props.help}>
      {(control) => (
        <>
          <SearchLine {...{ control, text, isBusy: search?.isBusy }} onFind={() => find(text.trim())} onText={setTyped} />
          <Hits
            search={search}
            how={shell.place.howTown}
            onPick={(hit) => {
              settings.change((tree) => setAt(tree, path, { ...getAt(tree, path), location: hit.label, lat: hit.latitude, lon: hit.longitude }));
              setTyped(null);
              forget();
              document.getElementById(control.id).focus();
            }}
          />
        </>
      )}
    </Field>
  );
};

// A place in the settings.
//   path    of the thing that has it: "/household/home" with `address` and `location`, or the config of a weather part
//   isTown  for the weather: `location` is its name, with `lat` and `lon`
export const PlaceField = ({ isTown = false, ...props }) => (isTown ? <TownField {...props} /> : <AddressField {...props} />);

// A place in a sheet: a saved one, a hit of the search, or the text as it was typed.
//   value      the name of the chosen place, '' = none
//   savedPlaces, onPickSaved   leave them out where only the search makes sense
//   canSearch  false in the privacy mode in which nothing is looked up
//   onPick     (hit of the search) or ({ typed }) -> void
//   onText     (text) -> void, what stands in the field and is no place yet
export const PlacePicker = ({ label, help, value, savedPlaces = [], canSearch, onPickSaved, onPick, onClear, onText }) => {
  const { shell } = useTexts();
  const [text, setText] = useState('');
  const { search, find, forget } = useSearch(false);
  const write = (next) => {
    setText(next);
    onText?.(next.trim());
  };
  const pick = (choose) => {
    choose();
    write('');
    forget();
  };
  const typed = text.trim();

  if (value) {
    return (
      <div>
        <p className="mb-1.5 text-label font-semibold">{label}</p>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-control bg-input py-0.5 pl-3.5 pr-0.5">
          <span className="min-w-0">{value}</span>
          <Button kind="quiet" onClick={onClear}>{shell.place.change}</Button>
        </div>
      </div>
    );
  }
  return (
    <Field label={label} help={[help, !canSearch && shell.place.searchIsOff].filter(Boolean).join(' ')} value={text} onChange={write}>
      {(control) => (
        <>
          {savedPlaces.length > 0 && <span className="mb-3 flex flex-wrap gap-2">{savedPlaces.map((place) => <button key={place.id} type="button" onClick={() => pick(() => onPickSaved(place))} className={chipClass(false)}>{place.name}</button>)}</span>}
          <SearchLine {...{ control, text, canSearch, isBusy: search?.isBusy }} onText={write} onFind={() => find(typed)} />
          <Hits search={search} how={shell.place.howAddress} onPick={(hit) => pick(() => onPick(hit))} />
          {typed && !search?.isBusy && (search?.hits?.length === 0 || search?.problem || !canSearch) && (
            <Button className="mt-2" onClick={() => pick(() => onPick({ typed }))}>{shell.place.asItIs}</Button>
          )}
        </>
      )}
    </Field>
  );
};
