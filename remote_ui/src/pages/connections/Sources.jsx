/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { useState } from 'react';
import { BUTTON_CLASS } from '../../ui/styles';
import { problemOf, testSource } from '../brief/briefApi';
import { Panel, Problem } from '../../ui/Panel';
import { SOURCES, clockText, momentText } from '../brief/texts';

const HOUR = 3600000;
const timeText = (at) => (Math.abs(Date.now() - at) < 12 * HOUR ? clockText(at) : momentText(at));

const PROBLEMS = {
  auth: 'The key was refused.',
  limit: 'The limit of the service is reached.',
  not_found: 'It found nothing.',
  network: 'It did not answer.',
  format: 'It answered in a way that the mirror does not understand.',
  switched_off: 'It is switched off.',
};
const ADVICE = {
  auth: 'Check the key under Integrations, Travel.',
  limit: 'Nothing to do, it works again later.',
  not_found: 'Nothing to do.',
  network: 'Check the internet connection of the mirror.',
  format: 'An update of Mirrorial can help.',
  switched_off: 'Switch it on under Integrations, Travel.',
};

// The AI is a source like the others, only that it is set up on this page and counts entries.
const AI_ADVICE = {
  ...ADVICE,
  auth: 'Check the key under "AI and privacy".',
  not_found: 'Check the name of the model under "AI and privacy".',
  network: 'Check the internet connection of the mirror, and the address of the server under "AI and privacy" if you typed one.',
};
const adviceFor = (id) => (id === 'model' ? AI_ADVICE : ADVICE);
// Transitous also says where an address is, and those searches are not counted.
const unitOf = (id) => ({ model: 'entries', transitous: 'requests for trains and ways' }[id] ?? 'requests');

const isInUse = ({ key }) => !['missing', 'switched_off'].includes(key);
const isBad = (source) => isInUse(source) && ['daily_limit', 'key_refused'].includes(source.state);

const stateText = ({ id, key, state, lastAnswerAt, nextPollAt, error, dailyCap }) => {
  if (key === 'missing') return 'Not in use. It needs a key.';
  if (key === 'switched_off') return 'Not in use. Its key is stored, but it is switched off in the travel settings.';
  switch (state) {
    case 'works': return `Works. Last answer: ${timeText(lastAnswerAt)}.`;
    case 'not_asked': return 'Ready. No entry needed it yet.';
    case 'daily_limit': return `The ${dailyCap} ${unitOf(id)} of today are used up. It goes on tomorrow.`;
    case 'key_refused': return `The key was refused: ${timeText(error.at)}. ${adviceFor(id).auth}`;
    default: return `${PROBLEMS[error?.kind] ?? 'It waits.'}${nextPollAt ? ` Next try: ${timeText(nextPollAt)}.` : ''}`;
  }
};

const Source = ({ source, onTested, onOpenKeys }) => {
  const [test, setTest] = useState(null); // { isRunning } | { text, isGood }
  const { name, what } = SOURCES[source.id];
  const openText = source.key === 'missing' ? 'Add a key' : 'Switch it on';

  const run = async () => {
    setTest({ isRunning: true });
    try {
      const { works, error } = await testSource(source.id);
      setTest(works ? { text: 'It works.', isGood: true } : { text: `${PROBLEMS[error]} ${adviceFor(source.id)[error]}`, isGood: false });
      onTested();
    } catch (error) {
      setTest({ text: problemOf(error), isGood: false });
    }
  };

  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 text-sm">
        <div className="font-semibold text-white">{what}</div>
        <div className="mt-0.5 text-slate-400">
          {source.attribution.url
            ? <a href={source.attribution.url} target="_blank" rel="noreferrer" className="rounded underline decoration-slate-600 underline-offset-2 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-[#ff8bbf]">{source.attribution.text}</a>
            : source.attribution.text}
          {isInUse(source) && ` · ${source.callsToday} of ${source.dailyCap} ${unitOf(source.id)} today`}
        </div>
        <div className={`mt-0.5 ${isBad(source) ? 'text-amber-300' : 'text-slate-300'}`}>{stateText(source)}</div>
        <div role="status" className={`mt-1 empty:hidden ${test?.isGood ? 'text-emerald-300' : 'text-amber-300'}`}>{test?.text && `Test: ${test.text}`}</div>
      </div>
      {!isInUse(source)
        ? <button type="button" onClick={() => onOpenKeys(source.id)} className={`shrink-0 ${BUTTON_CLASS}`} aria-label={`${openText}: ${name}`}>{openText}</button>
        : <button type="button" onClick={run} disabled={test?.isRunning} className={`shrink-0 ${BUTTON_CLASS}`} aria-label={`Test now: ${name}`}>{test?.isRunning ? 'Testing…' : 'Test now'}</button>}
    </li>
  );
};

//   sources     from useLoaded()
//   onOpenKeys  (id of the source) -> void
export const Sources = ({ sources: { data, problem, loading, reload }, onOpenKeys }) => {
  const bad = data?.filter(isBad) || [];
  const used = data?.filter(isInUse).length;
  const summary = (problem && 'Not known at the moment')
    || (!data && 'Looking…')
    || (bad.length ? `Needs a look: ${bad.map(({ id }) => SOURCES[id].name).join(', ')}` : `${used} in use`);
  return (
    <Panel id="brief-sources" title="Where the live information comes from" summary={summary} help="The mirror only asks when an entry needs it. A source with a key is optional.">
      {problem && <Problem text={problem} onRetry={reload} />}
      {!data && loading && <p className="text-sm text-slate-400">Looking…</p>}
      {data && (
        <ul className="divide-y divide-slate-800">
          {data.map((source) => <Source key={source.id} source={source} onTested={reload} onOpenKeys={onOpenKeys} />)}
        </ul>
      )}
    </Panel>
  );
};
