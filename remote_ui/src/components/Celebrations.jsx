import { useEffect } from 'react';
import axios from 'axios';
import { API_BASE } from '../api';
import { birthdaysOf } from './birthdays';
import { ActionProblem, Panel } from './brief/Panel';
import { nameOf } from './brief/texts';
import { useRun } from './brief/useRun';
import { Tick } from './Field';
import { BUTTON_CLASS, FIELD_CLASS, HELP_CLASS, LABEL_CLASS, QUIET_BUTTON_CLASS } from './styles';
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

// Shows a celebration on the mirror now, whatever day it is and whatever is not saved yet. The mirror ends it by itself.
//   modes  [[mode, text of the button]], the modes are those of backend/src/config/festive.js
const TryOut = ({ modes, look }) => {
  const { busy, problem, outcome, run, close } = useRun();
  useEffect(() => {
    if (!outcome) return undefined;
    const timer = window.setTimeout(close, TRY_OUT_MS);
    return () => window.clearTimeout(timer);
  }, [outcome, close]);

  const button = ([mode, text]) => (
    <button key={mode} type="button" disabled={Boolean(busy)} onClick={() => run(mode, () => axios.post(`${API_BASE}/festive/try-out`, { mode, look }))} className={BUTTON_CLASS}>
      {busy === mode ? 'Sending it to the mirror…' : text}
    </button>
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        {modes.map(button)}
      </div>
      <p role="status" className="text-sm text-emerald-300">{outcome && 'Look at the mirror. It ends by itself after two minutes.'}</p>
      {problem && <ActionProblem text={problem} />}
    </div>
  );
};

const listOf = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const away = (days) => (days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`);

// Who is celebrated, and who is not and why.
const Birthdays = ({ members, onEnterBirthday }) => {
  const { next, missing, hidden } = birthdaysOf(members, new Date());
  if (!next.length && !hidden.length) {
    return (
      <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
        <p>Nobody has a birthday entered yet, so the mirror has nothing to celebrate. Enter it under Household, in the field &quot;Birthday&quot; of each person.</p>
        <button type="button" onClick={() => onEnterBirthday(missing[0]?.id)} className={BUTTON_CLASS}>Enter a birthday</button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/70 px-4">
        {next.map(({ member, day, days, isLeapDay }) => (
          <li key={member.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-3 text-sm">
            <span className="font-medium text-white">{nameOf(member)}</span>
            <span className="text-slate-300">{inWords(day.slice(5))}, {away(days)}</span>
            {isLeapDay && <span className="w-full text-xs text-slate-400">Born on 29 February. In years without that day the mirror celebrates on 1 March.</span>}
          </li>
        ))}
        {hidden.map((member) => (
          <li key={member.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-3 text-sm">
            <span className="font-medium text-slate-400">{nameOf(member)}</span>
            <span className="text-slate-400">Not celebrated: &quot;Show on the mirror&quot; is off</span>
          </li>
        ))}
      </ul>
      {missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 text-sm text-slate-300">
          <span>No birthday is entered for {listOf(missing.map(nameOf))}.</span>
          <button type="button" onClick={() => onEnterBirthday(missing[0].id)} className={`-mx-3 ${QUIET_BUTTON_CLASS}`}>Enter it</button>
        </div>
      )}
    </div>
  );
};

// The festive days on the mirror. Saved with the other changes of the page.
//   festive          config.festive
//   members          of the household
//   onChange         (updater of the config) -> void
//   onEnterBirthday  (id of a member, or undefined when there is none yet) -> void
export const Celebrations = ({ festive, members, onChange, onEnterBirthday }) => {
  const { christmas, birthday } = festive;
  const change = (which) => (part) => onChange((draft) => {
    Object.assign(draft.festive[which], part);
    return draft;
  });
  const changeChristmas = change('christmas');

  return (
    <Panel id="celebrations" title="Celebrations" help="On these days the mirror dresses up by itself. Nothing on it is covered.">
      <Tick
        label="Christmas"
        help="A string of lights at the clock, snow, and a winter landscape along the bottom."
        checked={christmas.enabled}
        onChange={(enabled) => changeChristmas({ enabled })}
      />
      {christmas.enabled && (
        <>
          <LookChoice value={christmas.look} onChange={(look) => changeChristmas({ look })} />
          <div>
            <div className="grid gap-4 sm:grid-cols-2">
              <DayOfYear label="First day" value={christmas.from} onChange={(from) => changeChristmas({ from })} />
              <DayOfYear label="Last day" value={christmas.to} onChange={(to) => changeChristmas({ to })} />
            </div>
            <p className={HELP_CLASS}>
              Every year from {inWords(christmas.from)} to the end of {inWords(christmas.to)}{christmas.from > christmas.to ? ', over New Year' : ''}.
              {hasDay(christmas, '12-24') && ' On 24 December the tree stays dark until 18:00. Then it lights up, and a greeting appears.'}
            </p>
          </div>
        </>
      )}
      <TryOut look={christmas.look} modes={[['christmas', 'Show it now on the mirror'], ['christmas_eve', 'Show the moment of Christmas Eve']]} />
      <hr className="border-slate-800" />
      <Tick
        label="Birthdays"
        help="In the three days before, guests bring presents to the clock, more every day. On the birthday the name is written in gold and every module is decorated. At the full hour a mouse blows out the candles."
        checked={birthday.enabled}
        onChange={(enabled) => change('birthday')({ enabled })}
      />
      {birthday.enabled && <Birthdays members={members} onEnterBirthday={onEnterBirthday} />}
      <TryOut modes={[['birthday_before', 'Show the days before a birthday'], ['birthday', 'Show a birthday']]} />
    </Panel>
  );
};
