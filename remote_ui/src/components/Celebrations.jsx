import { useEffect } from 'react';
import axios from 'axios';
import { API_BASE } from '../api';
import { ActionProblem, Panel } from '../ui/Panel';
import { useRun } from '../ui/useRun';
import { Tick } from '../ui/old';
import { BUTTON_CLASS, FIELD_CLASS, HELP_CLASS, LABEL_CLASS } from '../ui/styles';
import paper from '../assets/christmas-paper.webp';
import village from '../assets/christmas-village.webp';

// The looks of config.festive.christmas.look, cut out of what the mirror draws.
const LOOKS = [
  { look: 'village', name: 'Winter village', picture: village },
  { look: 'paper', name: 'Paper lanterns', picture: paper },
];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const LENGTHS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const TRY_OUT_MS = 2 * 60 * 1000;

const two = (number) => `${number}`.padStart(2, '0');
const partsOf = (value) => value.split('-').map(Number);
const inWords = (value) => {
  const [month, day] = partsOf(value);
  return `${day} ${MONTHS[month - 1]}`;
};

// Days from the first to the last one, also over New Year.
const hasDay = ({ from, to }, day) => (from <= to ? from <= day && day <= to : from <= day || day <= to);

// A day of any year, as "12-23". There is no way to choose one that does not exist.
const DayOfYear = ({ label, value, onChange }) => {
  const [month, day] = partsOf(value);
  const choose = (newMonth, newDay) => onChange(`${two(newMonth)}-${two(Math.min(newDay, LENGTHS[newMonth - 1]))}`);
  return (
    <fieldset className="min-w-0">
      <legend className={LABEL_CLASS}>{label}</legend>
      <div className="grid grid-cols-[5rem_1fr] gap-2">
        <select aria-label="Day" value={day} onChange={(event) => choose(month, Number(event.target.value))} className={FIELD_CLASS}>
          {Array.from({ length: LENGTHS[month - 1] }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
        </select>
        <select aria-label="Month" value={month} onChange={(event) => choose(Number(event.target.value), day)} className={FIELD_CLASS}>
          {MONTHS.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
        </select>
      </div>
    </fieldset>
  );
};

const LookChoice = ({ value, onChange }) => (
  <fieldset className="min-w-0">
    <legend className={LABEL_CLASS}>Look</legend>
    <div className="grid gap-3 sm:grid-cols-2">
      {LOOKS.map(({ look, name, picture }) => (
        <label
          key={look}
          className="block cursor-pointer overflow-hidden rounded-xl border border-slate-700 bg-black transition has-[:checked]:border-[#ff8bbf] has-[:checked]:ring-1 has-[:checked]:ring-[#ff8bbf] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#ff8bbf]"
        >
          <img src={picture} alt="" width="640" height="240" className="block h-auto w-full" />
          <span className="flex min-h-[44px] items-center gap-3 bg-slate-950/70 px-3 text-sm font-medium text-white">
            <input type="radio" name="christmas-look" value={look} checked={value === look} onChange={() => onChange(look)} className="h-5 w-5 accent-[#ff8bbf]" />
            {name}
          </span>
        </label>
      ))}
    </div>
  </fieldset>
);

// Shows Christmas on the mirror now, whatever day it is and whatever is not saved yet. The mirror ends it by itself.
const TryOut = ({ look }) => {
  const { busy, problem, outcome, run, close } = useRun();
  useEffect(() => {
    if (!outcome) return undefined;
    const timer = window.setTimeout(close, TRY_OUT_MS);
    return () => window.clearTimeout(timer);
  }, [outcome, close]);

  const button = (mode, text) => (
    <button type="button" disabled={Boolean(busy)} onClick={() => run(mode, () => axios.post(`${API_BASE}/festive/try-out`, { mode, look }))} className={BUTTON_CLASS}>
      {busy === mode ? 'Sending it to the mirror…' : text}
    </button>
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        {button('christmas', 'Show it now on the mirror')}
        {button('christmas_eve', 'Show the moment of Christmas Eve')}
      </div>
      <p role="status" className="text-sm text-emerald-300">{outcome && 'Look at the mirror. It ends by itself after two minutes.'}</p>
      {problem && <ActionProblem text={problem} />}
    </div>
  );
};

// The festive days on the mirror. Saved with the other changes of the page.
//   festive   config.festive
//   onChange  (updater of the config) -> void
export const Celebrations = ({ festive, onChange }) => {
  const { christmas } = festive;
  const change = (part) => onChange((draft) => {
    Object.assign(draft.festive.christmas, part);
    return draft;
  });

  return (
    <Panel id="celebrations" title="Celebrations" help="On these days the mirror dresses up by itself. Nothing on it is covered.">
      <Tick
        label="Christmas"
        help="A string of lights at the clock, snow, and a winter landscape along the bottom."
        checked={christmas.enabled}
        onChange={(enabled) => change({ enabled })}
      />
      {christmas.enabled && (
        <>
          <LookChoice value={christmas.look} onChange={(look) => change({ look })} />
          <div>
            <div className="grid gap-4 sm:grid-cols-2">
              <DayOfYear label="First day" value={christmas.from} onChange={(from) => change({ from })} />
              <DayOfYear label="Last day" value={christmas.to} onChange={(to) => change({ to })} />
            </div>
            <p className={HELP_CLASS}>
              Every year from {inWords(christmas.from)} to the end of {inWords(christmas.to)}{christmas.from > christmas.to ? ', over New Year' : ''}.
              {hasDay(christmas, '12-24') && ' On 24 December the tree stays dark until 18:00. Then it lights up, and a greeting appears.'}
            </p>
          </div>
        </>
      )}
      <TryOut look={christmas.look} />
    </Panel>
  );
};
