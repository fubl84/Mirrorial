/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { useState } from 'react';
import { Field } from '../../ui/Field';
import { QUIET_BUTTON_CLASS, chipClass } from '../../ui/styles';
import { INFO_KINDS, readRoles, writeRole } from './calendarRoles';
import { Panel, Problem } from '../../ui/Panel';
import { listText, nameOf } from '../brief/texts';

const TITLE = 'Whose calendar is this?';
const OTHER_ROLES = [['shared', 'Everybody (shared)'], ['info', 'Information'], ['ignore', 'Leave out']];

// Whose entries stand in which calendar. It is saved with the other changes of the page.
//   calendars           from useLoaded()
//   household, context  as they are on the page, saved or not
export const CalendarRoles = ({ calendars: { data, problem, loading, reload }, ...props }) => (data
  ? <Roles calendars={data} {...props} />
  : (
    <Panel id="brief-calendars" title={TITLE}>
      {problem && <Problem text={problem} onRetry={reload} />}
      {loading && <p className="text-sm text-slate-400">Reading the calendars…</p>}
    </Panel>
  ));

const Roles = ({ calendars, household, context, onChange, onOpenCalendars, onOpenMembers }) => {
  const rows = readRoles(household, calendars, context);
  const open = rows.filter(({ isOpen }) => isOpen);
  // Once all is said it is folded, but not while somebody is choosing.
  const [startsOpen] = useState(open.length > 0 || !calendars.length || !household.members.length);
  const set = ({ calendar, role, owners, info, work }, more) => onChange((draft) => writeRole(draft, calendars, context, calendar.id, { role, owners, info, work, ...more }));

  return (
    <Panel
      id="brief-calendars"
      title={TITLE}
      summary={open.length ? `${open.length} of ${calendars.length} calendars ${open.length === 1 ? 'has' : 'have'} no owner yet` : `${calendars.length} ${calendars.length === 1 ? 'calendar' : 'calendars'}`}
      startsOpen={startsOpen}
      help="An entry is about the person whose calendar it stands in, unless the title names somebody else. In a work calendar plain meetings stay silent, and nothing from it is sent to the AI."
    >
      {open.length > 0 && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
          Nobody has said yet whose {open.length === 1 ? 'calendar this is' : 'calendars these are'}: {listText(open.map(({ calendar }) => calendar.summary))}.
          The mirror cannot tell whose entries these are. If something belongs to all of you, choose "Everybody (shared)".
        </p>
      )}
      {calendars.length === 0 && (
        <p className="text-sm text-slate-300">
          There is no calendar yet.{' '}
          <button type="button" onClick={onOpenCalendars} className={QUIET_BUTTON_CLASS}>Add a calendar</button>
        </p>
      )}
      {household.members.length === 0 && (
        <p className="text-sm text-slate-300">
          There is nobody in the household yet.{' '}
          <button type="button" onClick={onOpenMembers} className={QUIET_BUTTON_CLASS}>Add the family</button>
        </p>
      )}
      <ul className="space-y-3 empty:hidden">
        {rows.map((row) => {
          const { calendar, role, owners, info, work, isOpen } = row;
          return (
            <li key={calendar.id} className={`rounded-2xl border bg-slate-950/70 p-4 ${isOpen ? 'border-amber-500/40' : 'border-slate-800'}`}>
              <fieldset>
                <legend className="mb-2 text-sm font-semibold text-white">{calendar.summary}</legend>
                <div className="flex flex-wrap gap-2">
                  {household.members.map((member) => {
                    const isOwner = owners.includes(member.id);
                    return (
                      <button
                        key={member.id}
                        type="button"
                        aria-pressed={isOwner}
                        onClick={() => set(row, { role: 'person', info: null, owners: isOwner ? owners.filter((id) => id !== member.id) : [...owners, member.id] })}
                        className={chipClass(isOwner)}
                      >
                        {nameOf(member) || 'No name yet'}
                      </button>
                    );
                  })}
                  {OTHER_ROLES.map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={role === id && !isOpen}
                      onClick={() => set(row, { role: id, owners: [], info: id === 'info' ? info ?? 'other' : null })}
                      className={chipClass(role === id && !isOpen)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>
              {role === 'info' && (
                <div className="mt-3 sm:max-w-xs">
                  <Field label="Information about">
                    {(control) => (
                      <select {...control} value={info} onChange={(event) => set(row, { info: event.target.value })}>
                        {Object.entries(INFO_KINDS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                      </select>
                    )}
                  </Field>
                </div>
              )}
              {!isOpen && ['person', 'shared'].includes(role) && (
                <label className="-mb-3 flex min-h-[44px] w-fit cursor-pointer items-center gap-3 text-sm text-slate-200">
                  <input type="checkbox" checked={work} onChange={(event) => set(row, { work: event.target.checked })} className="h-5 w-5 accent-[#ff8bbf]" />
                  Work calendar
                </label>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
};
