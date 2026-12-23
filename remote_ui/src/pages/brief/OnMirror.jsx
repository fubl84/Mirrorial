import { useCallback, useEffect, useState } from 'react';
import { Clock, Info } from 'lucide-react';
import { useTexts } from '../../texts/index.js';
import { useSettings } from '../../settings/index.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { ChoiceField, TextField } from '../../ui/fields.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { Problem } from '../../ui/Panel.jsx';
import { useLoaded } from '../../ui/useLoaded.js';
import { fetchCard } from './briefApi.js';
import { MirrorCard } from './MirrorCard.jsx';
import { useBrief } from './useBrief.js';
import { Why } from './Why.jsx';

const MINUTE = 60000;
const nextTime = (hour) => {
  const time = new Date();
  time.setHours(hour, 0, 0, 0);
  if (time <= Date.now()) time.setDate(time.getDate() + 1);
  return time;
};
const TIMES = { now: () => null, evening: () => nextTime(19), morning: () => nextTime(7) };
// The value of a field for day and time, in the time of this browser.
const fieldTime = (date) => new Date(date - date.getTimezoneOffset() * MINUTE).toISOString().slice(0, 16);

// The choice stands beside the title, and on a phone it is as wide as the card. Its label is for a screen reader.
const BESIDE_TITLE = '[&_[role=radiogroup]>span]:mb-0 max-md:[&>div:first-child>div:last-child]:w-full max-md:[&_[role=radiogroup]>div]:flex max-md:[&_[role=radiogroup]_label]:flex-1 max-md:[&_[role=radiogroup]_label>span]:flex-1';

const useMinute = (isRunning) => {
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    if (!isRunning) return undefined;
    const timer = setInterval(() => setMinute((count) => count + 1), MINUTE);
    return () => clearInterval(timer);
  }, [isRunning]);
  return minute;
};

const NoCalendar = () => {
  const { brief: { card: t } } = useTexts();
  return <Notice action={<Button to="people">{t.addCalendar}</Button>}>{t.noCalendar}</Notice>;
};

// The card as the mirror shows it, now or at another time, with the reasons for what is on it and what is not.
export const OnMirror = () => {
  const { brief: { card: t } } = useTexts();
  const { family, words, revision, openSheet } = useBrief();
  const { sources, services } = useSettings().saved;
  const [{ look, at }, setLook] = useState({ look: 'now', at: null });
  const [isWhyOpen, setIsWhyOpen] = useState(false);
  const minute = useMinute(look === 'now');
  const { data, problem, loading, reload } = useLoaded(useCallback(async () => ({ ...await fetchCard(at), at }), [at]), `${revision} ${minute}`);
  const hasCalendar = sources.length > 0 || services.google.selectedCalendarIds.length > 0;

  return (
    <Card
      title={t.title}
      className={BESIDE_TITLE}
      action={<ChoiceField label={<span className="sr-only">{t.when}</span>} value={look} options={t.looks} onChange={(id) => setLook({ look: id, at: TIMES[id]() })} />}
    >
      <div className="grid grid-cols-1 gap-3.5">
        {look === 'other' && <TextField type="datetime-local" label={t.otherLabel} value={fieldTime(at)} onChange={(value) => { if (value) setLook({ look: 'other', at: new Date(value) }); }} />}
        {problem && <Problem text={problem} onRetry={reload} />}
        {!data && loading && <p className="text-small text-soft">{t.drawing}</p>}
        {data && (
          <div aria-busy={loading} className={problem ? 'opacity-50' : ''}>
            <MirrorCard card={data.card} theme={family.theme} />
            {data.at && <p className="mt-2 text-small text-soft">{t.later(words.moment(data.at))}</p>}
          </div>
        )}
        {!hasCalendar && <NoCalendar />}
        {data && (
          <div className="flex flex-wrap gap-x-1 gap-y-1">
            <Button icon={Info} aria-expanded={isWhyOpen} onClick={() => setIsWhyOpen(!isWhyOpen)}>{t.why}</Button>
            <Button kind="quiet" onClick={() => openSheet({ kind: 'what', card: data })}>{t.wrong}</Button>
            {look !== 'other' && <Button kind="quiet" icon={Clock} onClick={() => setLook({ look: 'other', at: at ?? new Date() })}>{t.other}</Button>}
          </div>
        )}
        {data && isWhyOpen && <Why card={data} />}
      </div>
    </Card>
  );
};
