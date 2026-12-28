import { useState } from 'react';
import { mirror } from '../../app/mirror.js';
import { route } from '../../app/route.js';
import { UPDATES, askForUpdate, newsOf, updates, wordsOf } from '../../app/updates.js';
import { UpdateNotice } from '../../app/UpdateNotice.jsx';
import { useStore } from '../../settings/createStore.js';
import { useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { More } from '../../ui/List.jsx';
import { ActionProblem } from '../../ui/Panel.jsx';
import { SwitchField } from '../../ui/fields.jsx';
import { announce } from '../../ui/announce.js';
import { keepFocus } from '../../ui/focus.js';
import { useRun } from '../../ui/useRun.js';
import { Line, Lines } from './Line.jsx';
import { News } from './News.jsx';
import { UpdateSheet } from './UpdateSheet.jsx';
import { UpdateSteps } from './UpdateSteps.jsx';

const CARD = 'updates';
const DAILY = '/system/updates/daily';
const BOX = 'grid grid-cols-1 gap-3 rounded-card bg-raised p-4';
const megabytes = (bytes) => Math.max(1, Math.round(bytes / 1_000_000));

const Offer = ({ offer: { version, releasedAt, size, news }, hindrance, isWaiting, onInstall }) => {
  const { system: { updates: texts }, format } = useTexts();
  return (
    <section aria-label={texts.offer(version)} className={BOX}>
      <div>
        <h3 className="font-bold leading-snug">{texts.offer(version)}</h3>
        <p className="mt-0.5 text-small text-soft">{texts.size(format.number(megabytes(size)), format.day(releasedAt))}</p>
      </div>
      {hindrance
        ? <p className="text-small font-semibold text-amber">{texts.hindrances[hindrance]}</p>
        : <Button kind="main" isWaiting={isWaiting} aria-label={texts.installIt(version)} className="md:justify-self-start" onClick={onInstall}>{texts.install}</Button>}
      {!hindrance && isWaiting && <p className="text-small font-semibold text-amber">{texts.saveFirst}</p>}
      <News news={news} />
    </section>
  );
};

// Which version this is, whether there is a newer one, and the way to it and back.
export const Updates = () => {
  const { system: { updates: texts }, shell, format } = useTexts();
  const { changes } = useSettings();
  const { versions } = useStore(mirror).answer ?? {};
  const state = useStore(updates);
  const isAtCard = useStore(route).address === UPDATES;
  const { run, busy, problem } = useRun();
  const [asked, setAsked] = useState(null); // { kind, version }
  const { answer } = state;
  const latest = newsOf(state);
  const isGoing = latest?.is === 'running';
  const isChanged = changes.length > 0;
  const ask = async () => {
    await askForUpdate();
    const { offer: found, problem: why } = updates.get().answer;
    announce((why && texts.problems[why]) || (found ? texts.offer(found.version) : texts.isNewest));
  };
  const close = () => {
    setAsked(null);
    keepFocus(CARD);
  };

  const parts = [versions?.backend, versions?.admin, versions?.display];
  // A mirror that somebody runs from the code does not know all of them.
  const isApart = parts.every(Boolean) && new Set(parts).size > 1;
  const { version = answer === null ? versions?.name : undefined, askedAt, problem: lastProblem, offer, hindrance, before, news } = answer ?? {};
  const about = (lastProblem && texts.problems[lastProblem]) || (askedAt ? !offer && texts.isNewest : answer && texts.neverAsked) || (offer && texts.runsNow);
  return (
    <Card id={CARD} title={texts.title}>
      <div className="grid grid-cols-1 gap-3.5">
        {isAtCard && !isGoing && <UpdateNotice />}
        {isGoing && (
          <div className={BOX}>
            <h3 className="font-bold leading-snug">{wordsOf(latest, shell.update).title}</h3>
            <UpdateSteps />
          </div>
        )}
        {offer && !isGoing && <Offer {...{ offer, hindrance }} isWaiting={isChanged} onInstall={() => setAsked({ kind: 'update', version: offer.version })} />}
      </div>
      <Lines>
        {version && (
          <div>
            <Line title={texts.version(version)} help={[about, askedAt && `${texts.askedAt(format.when(askedAt))}.`].filter(Boolean).join(' ')}>
              {answer && !isGoing && <Button isWaiting={Boolean(busy)} onClick={() => run('ask', ask)}>{texts.ask}</Button>}
            </Line>
            {isApart && !isGoing && <p className="pb-3 text-small text-amber">{texts.apart}</p>}
            {problem && <ActionProblem text={problem} />}
            {news?.length > 0 && <div className="pb-3"><More label={texts.news(version)} startsOpen={latest?.is === 'done'}><News news={news} /></More></div>}
          </div>
        )}
        <SwitchField path={DAILY} help={texts.askDailyHelp} />
        {before && !isGoing && (
          <Line title={texts.back(before.version)} help={texts.backHelp}>
            <Button kind="quiet" isWaiting={isChanged} aria-label={texts.back(before.version)} onClick={() => setAsked({ kind: 'back', version: before.version })}>{texts.backButton}</Button>
          </Line>
        )}
        {isChanged && before && !offer && !isGoing && <p className="py-2.5 text-small font-semibold text-amber">{texts.saveFirst}</p>}
      </Lines>
      {asked && <UpdateSheet {...asked} onClose={close} />}
    </Card>
  );
};
