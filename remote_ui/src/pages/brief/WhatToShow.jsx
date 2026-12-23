/* eslint-disable no-restricted-syntax -- words from before the new admin */
import { Field } from '../../ui/Field';
import { Tick } from '../../ui/old';
import { Panel } from '../../ui/Panel';

// The names of the switches in services.context.signals, and what they switch (backend/src/brief/card.js, note.js).
const SWITCHES = [
  { key: 'travel', label: 'Journeys', help: 'Trains and flights, arrivals, and who is away.' },
  { key: 'household', label: 'Bins and pickups', help: 'Which bin goes out tonight, and when somebody has to be picked up.' },
  { key: 'highlights', label: 'Entries that need nothing', help: 'Entries where there is nothing to pack, no time to leave and no clash.' },
  { key: 'birthdays', label: 'Birthdays', help: 'In the small note at the bottom. The presents and the party are under Mirror, Celebrations.' },
  { key: 'nextEvent', label: 'The next entry on an empty day', help: 'When there is nothing else to say.' },
];

// Saved with the other changes of the page.
//   onLines  (count) -> void
export const WhatToShow = ({ config, onChange, onLines }) => {
  const { context } = config.services;
  const change = (step) => onChange((draft) => {
    step(draft.services.context);
    return draft;
  });
  const lines = Math.min(3, Math.max(1, config.moduleSettings.daily_brief?.maxItems ?? 3));
  const isOn = (key) => context.signals[key] !== false;
  const off = SWITCHES.filter(({ key }) => !isOn(key));

  return (
    <Panel
      id="brief-show"
      title="What the mirror may show"
      summary={off.length ? `Switched off: ${off.map(({ label }) => label).join(', ')}` : `Everything, ${lines} ${lines === 1 ? 'line' : 'lines'} at most`}
    >
      <div className="grid gap-3 md:grid-cols-2">
        {SWITCHES.map(({ key, label, help }) => (
          <Tick key={key} label={label} help={help} checked={isOn(key)} onChange={(isShown) => change(({ signals }) => { signals[key] = isShown; })} />
        ))}
        <Tick
          label="Leave out what happens every week"
          help="School, training and regular meetings only appear when something is different that day."
          checked={context.suppressRoutineRecurringEvents !== false}
          onChange={(isLeftOut) => change((draft) => { draft.suppressRoutineRecurringEvents = isLeftOut; })}
        />
      </div>
      <div className="sm:max-w-xs">
        <Field label="Lines at most">
          {(control) => (
            <select {...control} value={lines} onChange={(event) => onLines(Number(event.target.value))}>
              {[1, 2, 3].map((count) => <option key={count} value={count}>{count}</option>)}
            </select>
          )}
        </Field>
      </div>
    </Panel>
  );
};
