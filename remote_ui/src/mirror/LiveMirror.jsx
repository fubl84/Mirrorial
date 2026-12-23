import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import {
  Blocks, CalendarDays, Clock, CloudSun, Home, Newspaper, RefreshCw, Route,
} from 'lucide-react';
import { forDisplay } from '../../../backend/src/settings/forDisplay.mjs';
import { getBackendOrigin } from '../api';
import de from '../texts/picture.de';
import en from '../texts/picture.en';
import { connectPicture, findPart, placesOf, uprightSize, withPageHeld } from './bridge';

const PATIENCE = 20000;
const NEXT_TRY = 30000;

const ICONS = {
  calendar: CalendarDays,
  clock: Clock,
  daily_brief: Newspaper,
  home_assistant: Home,
  module_rotator: RefreshCw,
  travel_time: Route,
  weather: CloudSun,
};

const askMirror = async (method, path, data) => {
  try {
    const answer = await axios({ method, url: `${getBackendOrigin()}${path}`, data });
    return { status: answer.status, body: answer.data };
  } catch (error) {
    return { status: error.response?.status ?? 0, body: error.response?.data ?? null };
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
        const answer = await fetch(`${getBackendOrigin()}/preview/`, { method: 'HEAD' });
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

const inPercent = (rect, { width, height }) => ({
  left: `${(rect.x / width) * 100}%`,
  top: `${(rect.y / height) * 100}%`,
  width: `${(rect.w / width) * 100}%`,
  height: `${(rect.h / height) * 100}%`,
});

const Boxes = ({ places, partOf, size, names }) => places.map((place) => {
  const { type } = partOf(place.id);
  const Icon = ICONS[type] || Blocks;
  return (
    <div
      key={place.id}
      className="absolute flex flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border border-white/20 bg-white/5 text-xs text-slate-300"
      style={inPercent(place, size)}
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span className="max-w-full truncate px-1">{names[type] || type}</span>
    </div>
  );
});

// The mirror as it looks with `settings`, drawn by the display app itself.
//   settings   the tree with the values of the sections mirror and system
//   size       { width, height } as the display reports them. Without it: 1080 x 1920
//   only       id of a module. Shows this part of the mirror alone, and nothing when it is not on it
//   onRects    gets [{ id, x, y, w, h }] in points of the mirror, at the start and whenever a part is somewhere else
//   children   lie over the whole mirror, also when only a part of it is seen
export default function LiveMirror({ settings, size: reported = null, only = null, onRects = null, children = null }) {
  const words = document.documentElement.lang === 'de' ? de : en;
  const made = forDisplay(settings);
  const display = only ? withPageHeld(made, only) : made;
  const size = uprightSize(reported, settings.system.rotation);

  const address = usePictureAddress();
  const [drawn, setDrawn] = useState(null);
  const [isLate, setIsLate] = useState(false);
  const frame = useRef(null);
  const picture = useRef(null);

  const places = drawn || placesOf(display, size);
  const part = only && findPart(display, size, only);
  const seen = (part && places.find(({ id }) => id === part.id)) || { x: 0, y: 0, w: size.width, h: size.height };

  useEffect(() => {
    picture.current = connectPicture({ getFrame: () => frame.current?.contentWindow, ask: askMirror, onShown: setDrawn });
    return () => picture.current.close();
  }, []);

  useEffect(() => {
    // The picture is not turned: it stands as somebody in front of the mirror sees it.
    picture.current.show({ ...size, cut: part ? seen : null, config: { ...display, system: { ...display.system, rotation: 0 } } });
  });

  useEffect(() => {
    if (!address) {
      return undefined;
    }
    const timer = setTimeout(() => setIsLate(true), PATIENCE);
    return () => clearTimeout(timer);
  }, [address]);

  const report = useRef(null);
  const placesText = JSON.stringify(places);
  useEffect(() => {
    report.current = onRects;
  });
  useEffect(() => {
    report.current?.(JSON.parse(placesText));
  }, [placesText]);

  if (only && !part) {
    return null;
  }

  const isMissing = !drawn && (address === '' || isLate);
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
          className={`absolute ${drawn ? '' : 'bg-black'}`}
          style={inPercent({ x: -seen.x, y: -seen.y, w: size.width, h: size.height }, { width: seen.w, height: seen.h })}
        >
          {!drawn && <Boxes places={places} partOf={(id) => findPart(display, size, id)} size={size} names={words.parts} />}
          {children}
        </div>
      </div>
      {isMissing && <p role="status" className="mt-2 text-sm text-slate-400">{words.missing}</p>}
    </div>
  );
}
