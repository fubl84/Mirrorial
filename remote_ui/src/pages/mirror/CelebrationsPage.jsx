import { useEffect } from 'react';
import { Cake, ChevronDown, Eye, TreePine } from 'lucide-react';
import { api } from '../../app/api.js';
import paper from '../../assets/christmas-paper.webp';
import village from '../../assets/christmas-village.webp';
import { useIsChangedAt, useSetting, useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { Card, Columns, FieldPair, Stack } from '../../ui/Card.jsx';
import { FieldGroup } from '../../ui/Field.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { Page } from '../../ui/Page.jsx';
import { ActionProblem } from '../../ui/Panel.jsx';
import { SwitchField } from '../../ui/fields.jsx';
import { fieldClass } from '../../ui/styles.js';
import { useField } from '../../ui/useField.js';
import { useRun } from '../../ui/useRun.js';
import { dayOf, daysIn, hasDay, monthsIn, partsOfDay, rangeText } from './days.js';

const LOOKS = { village, paper }; // cut out of what the mirror draws
const TRY_OUT_MS = 2 * 60 * 1000; // as in backend/src/config/festive.js

const Select = ({ label, value, isChanged, onChange, children }) => (
  <span className="relative block min-w-0">
    <select aria-label={label} value={value} onChange={(event) => onChange(Number(event.target.value))} className={`${fieldClass({ isChanged })} appearance-none pr-9`}>{children}</select>
    <ChevronDown size={18} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
  </span>
);

// A day of any year.
const DayField = ({ path }) => {
  const field = useField({ path });
  const { mirror: { celebrations: texts }, format } = useTexts();
  const [month, day] = partsOfDay(field.value);
  const { label, isChanged, set } = field;
  return (
    <FieldGroup field={field}>
      <div className="grid grid-cols-[5.2rem_minmax(0,1fr)] gap-2">
        <Select label={texts.dayOf(label, texts.day)} value={day} isChanged={isChanged} onChange={(next) => set(dayOf(month, next))}>
          {Array.from({ length: daysIn(month) }, (_, index) => <option key={index} value={index + 1}>{texts.dayAlone(index + 1)}</option>)}
        </Select>
        <Select label={texts.dayOf(label, texts.month)} value={month} isChanged={isChanged} onChange={(next) => set(dayOf(next, day))}>
          {monthsIn(format.locale).map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
        </Select>
      </div>
    </FieldGroup>
  );
};

const LookField = ({ path }) => {
  const field = useField({ path });
  const { mirror: { celebrations: texts } } = useTexts();
  return (
    <FieldGroup field={field} role="radiogroup">
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.entries(LOOKS).map(([look, picture]) => (
          <label key={look} className={`relative block cursor-pointer overflow-hidden rounded-control border bg-black has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-pink ${field.value === look ? 'border-pink shadow-[0_0_0_1px_theme(colors.pink)]' : 'border-control'}`}>
            <img src={picture} alt="" width="640" height="240" className="block h-auto w-full" />
            <span className="flex min-h-[44px] items-center gap-3 bg-raised px-3.5 text-label font-semibold">
              <span aria-hidden className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${field.value === look ? 'border-pink' : 'border-control'}`}>{field.value === look && <span className="h-2.5 w-2.5 rounded-full bg-pink" />}</span>
              {texts.looks[look]}
            </span>
            <input type="radio" name="christmas-look" value={look} checked={field.value === look} onChange={() => field.set(look)} className="absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-control outline-none" />
          </label>
        ))}
      </div>
    </FieldGroup>
  );
};

// Shows it on the wall, whatever day it is and whatever is not saved yet. The mirror ends it by itself, and no save is needed.
//   modes  of TRY_OUT_MODES in backend/src/config/festive.js
const TryOut = ({ modes, look }) => {
  const { mirror: { celebrations: texts } } = useTexts();
  const { busy, problem, outcome, run, close } = useRun();
  useEffect(() => {
    if (!outcome) return undefined;
    announce(texts.shown);
    const timer = setTimeout(close, TRY_OUT_MS);
    return () => clearTimeout(timer);
  }, [outcome, close, texts]);
  return (
    <Card title={texts.tryOut} help={texts.tryOutHelp}>
      <div className="grid gap-3">
        <div className="flex flex-wrap gap-2.5">
          {modes.map((mode) => <Button key={mode} icon={Eye} isWaiting={Boolean(busy)} onClick={() => run(mode, () => api.post('/festive/try-out', { mode, look }))}>{busy === mode ? texts.sending : texts.modes[mode]}</Button>)}
        </div>
        {outcome && <Notice tone="green">{texts.shown}</Notice>}
        {problem && <ActionProblem text={problem} />}
      </div>
    </Card>
  );
};

// The days on which the mirror dresses up.
export const CelebrationsPage = () => {
  const { mirror: { title, celebrations: texts }, format } = useTexts();
  const { christmas } = useSettings().draft.festive;
  const { value: look } = useSetting('/festive/christmas/look');
  // A link can lead to a day that was changed before Christmas was switched off.
  const isChanged = useIsChangedAt('mirror/celebrations');
  return (
    <Page address="mirror/celebrations" title={texts.title} sub={texts.sub} back={{ to: 'mirror', label: title }}>
      <Columns>
        <Stack>
          <Card title={texts.christmas} help={texts.christmasHelp} action={<TreePine size={24} aria-hidden className="text-pink" />}>
            <div className="grid gap-4">
              <SwitchField path="/festive/christmas/enabled" />
              {(christmas.enabled || isChanged) && (
                <>
                  <LookField path="/festive/christmas/look" />
                  <div className="grid gap-1.5">
                    <FieldPair><DayField path="/festive/christmas/from" /><DayField path="/festive/christmas/to" /></FieldPair>
                    <p className="text-small text-soft">{texts.everyYear(rangeText(christmas, texts, format.locale), christmas.from > christmas.to)} {hasDay(christmas, '12-24') && texts.eve}</p>
                  </div>
                </>
              )}
            </div>
          </Card>
        </Stack>
        <Stack>
          <Card title={texts.birthdays} help={texts.birthdaysHelp} action={<Cake size={24} aria-hidden className="text-pink" />}>
            <SwitchField path="/festive/birthday/enabled" />
            <Button to="people" className="mt-2">{texts.toPeople}</Button>
          </Card>
          <TryOut modes={['christmas', 'christmas_eve']} look={look} />
        </Stack>
      </Columns>
    </Page>
  );
};
