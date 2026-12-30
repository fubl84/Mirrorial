import { useEffect, useRef, useState } from 'react';
import { forDisplay } from '../../../backend/src/settings/forDisplay.mjs';
import { API_BASE, request } from '../app/api';
import { notes } from '../app/notes.js';
import { iconOf } from '../modules/index.js';
import { useStore } from '../settings/createStore.js';
import { useTexts } from '../texts';
import { connectPicture, findPart, inPercent, placesOf, uprightSize, withPageHeld } from './bridge';

const NEXT_TRY = 30000;
const PATIENCE = 10000;

// A browser opens six connections to the mirror. When it hangs, those of the picture must not stand in the way of a save.
const askMirror = async (method, path, body) => {
  const options = { body: method === 'GET' ? undefined : body, patience: PATIENCE, isByItself: true };
  try {
    return { status: 200, body: await request(method, path.slice(API_BASE.length), options) };
  } catch ({ status, body: refusal }) {
    return { status, body: refusal };
  }
};

// The address of the picture, null while it is looked up, '' when this mirror has none.
const usePictureAddress = () => {
  const [address, setAddress] = useState(null);
  useEffect(() => {
    let timer;
    let isGone = false;
    const look = async () => {
      try {
        const answer = await fetch('/preview/', { method: 'HEAD' });
        if (!isGone) {
          setAddress(answer.ok ? answer.url : '');
        }
      } catch (error) {
        if (!isGone) {
          timer = setTimeout(look, NEXT_TRY);
        }
      }
    };
    look();
    return () => {
      isGone = true;
      clearTimeout(timer);
    };
  }, []);
  return address;
};

const namesOf = (places) => JSON.stringify(places.map(({ id }) => id));

const Boxes = ({ places, partOf, size, names }) => places.map((place) => {
  const { type } = partOf(place.id);
  const Icon = iconOf(type);
  return (
    <div
      key={place.id}
      className="absolute flex flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border border-line bg-card text-tiny text-soft"
      style={inPercent(place, size)}
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span className="max-w-full truncate px-1">{names[type] || type}</span>
    </div>
  );
});

const Picture = ({ display, size, only, onRects, children }) => {
  const { picture: words, modules } = useTexts();
  const address = usePictureAddress();
  const [drawn, setDrawn] = useState(null);
  const [isLate, setIsLate] = useState(false);
  const frame = useRef(null);
  const picture = useRef(null);

  const isThere = Boolean(drawn) && !isLate;
  const expected = placesOf(display, size);
  // What is drawn can still be the mirror from before a change, or nothing at all when the display cannot draw these settings.
  const places = isThere && namesOf(drawn) === namesOf(expected) ? drawn : expected;
  const part = only && findPart(display, size, only);
  const seen = (part && places.find(({ id }) => id === part.id)) || { x: 0, y: 0, w: size.width, h: size.height };

  useEffect(() => {
    const onShown = (rects) => {
      setDrawn(rects);
      setIsLate(false);
    };
    picture.current = connectPicture({ getFrame: () => frame.current?.contentWindow, ask: askMirror, onShown, onLate: () => setIsLate(true) });
    return () => picture.current.close();
  }, []);

  useEffect(() => {
    // The picture is not turned: it stands as somebody in front of the mirror sees it.
    picture.current.show({ ...size, cut: part ? seen : null, config: { ...display, system: { ...display.system, rotation: 0 } } });
  });

  // A note is on the wall at once, so it is in the picture at once too.
  const { notes: written } = useStore(notes);
  const noteIds = written && namesOf(written);
  useEffect(() => { picture.current.showNotes(); }, [noteIds]);

  const report = useRef(null);
  const placesText = JSON.stringify(places);
  useEffect(() => {
    report.current = onRects;
  });
  useEffect(() => {
    report.current?.(JSON.parse(placesText));
  }, [placesText]);

  const isMissing = address === '' || (address !== null && isLate);
  return (
    <div>
      <div className="relative w-full overflow-hidden bg-black" style={{ aspectRatio: `${seen.w} / ${seen.h}` }}>
        <div role="img" aria-label={words.label} className="absolute inset-0">
          {address && (
            <iframe
              ref={frame}
              src={address}
              title={words.label}
              tabIndex={-1}
              inert=""
              className="absolute inset-0 h-full w-full border-0"
            />
          )}
        </div>
        <div
          className={`absolute ${isThere ? '' : 'bg-black'}`}
          style={inPercent({ x: -seen.x, y: -seen.y, w: size.width, h: size.height }, { width: seen.w, height: seen.h })}
        >
          {!isThere && <Boxes places={places} partOf={(id) => findPart(display, size, id)} size={size} names={modules.types} />}
          {children}
        </div>
      </div>
      {isMissing && <p role="status" className="mt-2 text-small text-soft">{words.missing}</p>}
    </div>
  );
};

// The mirror as it looks with `settings`, drawn by the display app itself.
//   settings   the tree with the values of the sections mirror and system
//   size       { width, height } as the display reports them. Without it: 1080 x 1920
//   now        { scene, until } holds a time of day, null shows the one that it is. Without it everything is seen at any time
//   only       id of a module. Shows this part of the mirror alone, and nothing when it is not on it
//   onRects    gets [{ id, x, y, w, h }] in points of the mirror, at the start and whenever a part is somewhere else
//   children   lie over the whole mirror, also when only a part of it is seen
export default function LiveMirror({ settings, now, size: reported = null, only = null, onRects = null, children = null }) {
  const { scenes, ...rest } = forDisplay(settings);
  const display = { ...rest, scenes: scenes && now !== undefined ? { ...scenes, now } : null };
  const size = uprightSize(reported, settings.system.rotation);
  if (only && !findPart(display, size, only)) {
    return null;
  }
  return <Picture display={only ? withPageHeld(display, only) : display} size={size} only={only} onRects={onRects}>{children}</Picture>;
}
