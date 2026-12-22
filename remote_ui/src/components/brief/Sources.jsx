import { useState } from 'react';
import { BUTTON_CLASS } from '../styles';
import { problemOf, testSource } from './briefApi';
import { Panel, Problem } from './Panel';
import { SOURCES, clockText, momentText } from './texts';

const HOUR = 3600000;
const timeText = (at) => (Math.abs(Date.now() - at) < 12 * HOUR ? clockText(at) : momentText(at));

const PROBLEMS = {
  auth: 'The key was refused.',
  limit: 'The limit of the service is reached.',
  not_found: 'It found nothing.',
  network: 'It did not answer.',
  format: 'It answered in a way that the mirror does not understand.',
};
const ADVICE = {
  auth: 'Check the key under Integrations, Travel.',
  limit: 'Nothing to do, it works again later.',
  not_found: 'Nothing to do.',
  network: 'Check the internet connection of the mirror.',
  format: 'An update of Mirrorial can help.',
};

const isBad = ({ key, state }) => key !== 'missing' && ['daily_limit', 'key_refused'].includes(state);

const stateText = ({ key, state, lastAnswerAt, nextPollAt, error, dailyCap }) => {
  if (key === 'missing') return 'Not in use. It needs a key.';
  switch (state) {
    case 'works': return `Works. Last answer: ${timeText(lastAnswerAt)}.`;
    case 'not_asked': return 'Ready. There was nothing to ask yet.';
    case 'daily_limit': return `The ${dailyCap} requests of today are used up. It goes on tomorrow.`;
    case 'key_refused': return `The key was refused: ${timeText(error.at)}. ${ADVICE.auth}`;
    default: return `${PROBLEMS[error?.kind] ?? 'It waits.'}${nextPollAt ? ` Next try: ${timeText(nextPollAt)}.` : ''}`;
  }
};

const Source = ({ source, onTested, onOpenKeys }) => {
  const [test, setTest] = useState(null); // { isRunning } | { text, isGood }
  const { name, what } = SOURCES[source.id];

  const run = async () => {
    setTest({ isRunning: true });
    try {
      const { works, error } = await testSource(source.id);
      setTest(works ? { text: 'It works.', isGood: true } : { text: `${PROBLEMS[error]} ${ADVICE[error]}`, isGood: false });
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
          <a href={source.attribution.url} target="_blank" rel="noreferrer" className="rounded underline decoration-slate-600 underline-offset-2 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-[#ff8bbf]">{source.attribution.text}</a>
          {source.key !== 'missing' && ` · ${source.callsToday} of ${source.dailyCap} requests today`}
        </div>
        <div className={`mt-0.5 ${isBad(source) ? 'text-amber-300' : 'text-slate-300'}`}>{stateText(source)}</div>
        <div role="status" className={`mt-1 empty:hidden ${test?.isGood ? 'text-emerald-300' : 'text-amber-300'}`}>{test?.text && `Test: ${test.text}`}</div>
      </div>
      {source.key === 'missing'
        ? <button type="button" onClick={onOpenKeys} className={`shrink-0 ${BUTTON_CLASS}`} aria-label={`Add a key: ${name}`}>Add a key</button>
        : <button type="button" onClick={run} disabled={test?.isRunning} className={`shrink-0 ${BUTTON_CLASS}`} aria-label={`Test now: ${name}`}>{test?.isRunning ? 'Testing…' : 'Test now'}</button>}
    </li>
  );
};

//   sources  from useLoaded()
export const Sources = ({ sources: { data, problem, loading, reload }, onOpenKeys }) => {
  const bad = data?.filter(isBad) || [];
  const used = data?.filter(({ key }) => key !== 'missing').length;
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
