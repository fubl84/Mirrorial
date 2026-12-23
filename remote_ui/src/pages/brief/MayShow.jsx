import { useTexts } from '../../texts/index.js';
import { Card } from '../../ui/Card.jsx';
import { ChoiceField, SwitchField } from '../../ui/fields.jsx';

const CONTEXT = '/services/context';
const SWITCHES = [
  ['journeys', 'signals/travel'], ['bins', 'signals/household'], ['calmEntries', 'signals/highlights'], ['birthdays', 'signals/birthdays'],
  ['nextEntry', 'signals/nextEvent'], ['withoutWeekly', 'suppressRoutineRecurringEvents'],
];
// The label stands beside the choice, as it does beside a switch.
const IN_ONE_ROW = '[&>div]:flex [&>div]:flex-wrap [&>div]:items-center [&>div]:justify-between [&>div]:gap-x-2 [&>div>span]:mb-0 [&>div>span]:py-1';

export const MayShow = () => {
  const { brief: { mayShow: t } } = useTexts();
  return (
    <Card title={t.title}>
      <div className="divide-y divide-line [&>[data-setting]]:py-1">
        {SWITCHES.map(([label, path]) => <SwitchField key={path} path={`${CONTEXT}/${path}`} help={t.help[label]} />)}
        <div className={`pt-2 ${IN_ONE_ROW}`}><ChoiceField path={`${CONTEXT}/maxLines`} /></div>
      </div>
    </Card>
  );
};
