/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { Plus } from 'lucide-react';
import { BUTTON_CLASS, QUIET_BUTTON_CLASS } from '../../ui/styles';
import { Outcome } from './Outcome';
import { ActionProblem, Panel, Problem } from '../../ui/Panel';
import { effectTexts, matchText, nameOf, originText } from './texts';
import { useRun } from '../../ui/useRun';

const hitsText = (hits) => (hits === 1 ? 'one entry in the next 14 days' : `${hits} entries in the next 14 days`);

const Rule = ({ rule, family, busy, onSwitch, onEdit, onDelete, onOpenMember }) => {
  const name = matchText(rule.match);
  const isProfile = rule.origin === 'profile';
  const member = isProfile && family.members.find(({ id }) => id === rule.people[0]);
  const effects = effectTexts(rule, family);
  return (
    <li className={`rounded-2xl border border-slate-800 bg-slate-950/70 p-4 ${rule.enabled ? '' : 'border-dashed'}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 text-sm">
          <div className="break-words font-semibold text-white">{name}</div>
          <div className="mt-1 text-slate-200">{effects.length ? `${effects.join(', ')}.`.replace(/^./, (first) => first.toUpperCase()) : 'Does nothing.'}</div>
          {rule.note && <div className="mt-1 break-words text-slate-300">Note: {rule.note}</div>}
          {rule.oldText && (
            <div className="mt-2 break-words border-l-2 border-slate-700 pl-3 text-slate-300">
              <div className="text-xs text-slate-400">Text from the earlier version. It is not on the mirror.</div>
              <div className="whitespace-pre-line">{rule.oldText}</div>
            </div>
          )}
          <div className="mt-1 text-xs text-slate-400">{originText(rule, family)} · {rule.enabled ? hitsText(rule.hits) : 'switched off'}</div>
        </div>
        {!isProfile && (
          <button
            type="button"
            role="switch"
            aria-checked={rule.enabled}
            aria-label={`${name}: rule in use`}
            disabled={busy}
            onClick={onSwitch}
            className="flex h-11 w-14 shrink-0 items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#ff8bbf] disabled:opacity-50"
          >
            <span aria-hidden className={`flex h-6 w-11 items-center rounded-full p-0.5 transition ${rule.enabled ? 'bg-[#ff8bbf]' : 'bg-slate-700'}`}>
              <span className={`h-5 w-5 rounded-full bg-white transition ${rule.enabled ? 'translate-x-5' : ''}`} />
            </span>
          </button>
        )}
      </div>
      <div className="-mb-2 -ml-3 mt-1 flex flex-wrap">
        {isProfile
          ? member && <button type="button" onClick={() => onOpenMember(member.id)} className={QUIET_BUTTON_CLASS}>Open the profile of {nameOf(member)}</button>
          : <button type="button" disabled={busy} onClick={onEdit} aria-label={`Change: ${name}`} className={QUIET_BUTTON_CLASS}>Change</button>}
        <button type="button" disabled={busy} onClick={onDelete} aria-label={`Delete: ${name}`} className={QUIET_BUTTON_CLASS}>Delete</button>
      </div>
    </li>
  );
};

// Everything that the family has said about entries.
//   rules    from useLoaded()
//   onSheet  (what the sheet is about) -> void
export const RuleList = ({ rules: { data, problem, loading, reload }, family, answers, onSheet, onOpenMember }) => {
  const { busy, problem: actionProblem, outcome, run, close } = useRun();
  const list = (rules) => (
    <ul className="grid gap-3 xl:grid-cols-2">
      {rules.map((rule) => (
        <Rule
          key={rule.id}
          rule={rule}
          family={family}
          busy={busy !== ''}
          onSwitch={() => run(rule.id, () => answers.setEnabled(rule, !rule.enabled))}
          onEdit={() => onSheet({ kind: 'edit', rule })}
          onDelete={() => run(rule.id, () => answers.remove(rule))}
          onOpenMember={onOpenMember}
        />
      ))}
    </ul>
  );
  const inUse = data?.filter(({ enabled, hits }) => enabled && hits > 0) || [];
  const others = data?.filter((rule) => !inUse.includes(rule)) || [];

  return (
    <Panel
      id="brief-rules"
      title="Rules"
      help="All that you have answered, and the words from the profiles of the family. A rule counts from the moment it is saved."
    >
      {outcome && <Outcome outcome={outcome} accent={family.accent} onUndone={close} onDone={close} />}
      {actionProblem && <ActionProblem text={`That is not saved. ${actionProblem}`} />}
      {problem && <Problem text={problem} onRetry={reload} />}
      {!data && loading && <p className="text-sm text-slate-400">Reading the rules…</p>}
      {data?.length === 0 && <p className="text-sm text-slate-300">No rules yet. Each answer to a question becomes one, and you can add your own.</p>}
      {inUse.length > 0 && list(inUse)}
      {others.length > 0 && (
        <details open={inUse.length === 0} className="rounded-xl border border-slate-800 p-4">
          <summary className="cursor-pointer rounded text-sm font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[#ff8bbf]">
            Switched off, or without an entry in the next 14 days ({others.length})
          </summary>
          <div className="mt-3">{list(others)}</div>
        </details>
      )}
      <button type="button" onClick={() => onSheet({ kind: 'add' })} className={`flex items-center gap-2 ${BUTTON_CLASS}`}><Plus size={18} aria-hidden /> Add a rule</button>
    </Panel>
  );
};
