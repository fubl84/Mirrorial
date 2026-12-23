import { useEffect } from 'react';
import axios from 'axios';
import { API_BASE } from '../api';
import { ActionProblem, Panel } from './brief/Panel';
import { useRun } from './brief/useRun';
import { Tick } from './Field';
import { BUTTON_CLASS, FIELD_CLASS, HELP_CLASS, LABEL_CLASS } from './styles';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const LENGTHS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const TRY_OUT_MS = 2 * 60 * 1000;

const two = (number) => `${number}`.padStart(2, '0');
const partsOf = (value) => value.split('-').map(Number);
const inWords = (value) => {
  const [month, day] = partsOf(value);
  return `${day} ${MONTHS[month - 1]}`;
};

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

// Shows a mode on the mirror now, whatever day it is and whatever is not saved yet. The mirror ends it by itself.
const TryOut = ({ mode }) => {
  const { busy, problem, outcome, run, close } = useRun();
  useEffect(() => {
    if (!outcome) return undefined;
    const timer = window.setTimeout(close, TRY_OUT_MS);
    return () => window.clearTimeout(timer);
  }, [outcome, close]);

  return (
    <div className="space-y-3">
      <button type="button" disabled={Boolean(busy)} onClick={() => run('show', () => axios.post(`${API_BASE}/festive/try-out`, { mode }))} className={BUTTON_CLASS}>
        {busy ? 'Sending it to the mirror…' : 'Show it now on the mirror for two minutes'}
      </button>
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
        <div>
          <div className="grid gap-4 sm:grid-cols-2">
            <DayOfYear label="First day" value={christmas.from} onChange={(from) => change({ from })} />
            <DayOfYear label="Last day" value={christmas.to} onChange={(to) => change({ to })} />
          </div>
          <p className={HELP_CLASS}>
            Every year from {inWords(christmas.from)} to the end of {inWords(christmas.to)}{christmas.from > christmas.to ? ', over New Year' : ''}.
          </p>
        </div>
      )}
      <TryOut mode="christmas" />
    </Panel>
  );
};
