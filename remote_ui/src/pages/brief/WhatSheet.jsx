import { useTexts } from '../../texts/index.js';
import { Sheet } from '../../ui/Sheet.jsx';
import { List } from '../../ui/List.jsx';
import { eventOfLine, isOver } from './rules.js';
import { useBrief } from './useBrief.js';

const Choice = ({ title, sub, onClick }) => (
  <li>
    <button type="button" onClick={onClick} className="flex min-h-[56px] w-full flex-col justify-center rounded-lg py-2 text-left hover:bg-raised">
      <span className="font-semibold">{title}</span>
      {sub && <span className="text-small text-soft">{sub}</span>}
    </button>
  </li>
);

// "Something is wrong": first what it is about.
//   card  the answer of GET /brief/explain, for the time that somebody looks at
export const WhatSheet = ({ card: { card: { lines }, left } }) => {
  const { brief: { whatIsWrong: t } } = useTexts();
  const { events, words, openSheet, closeSheet } = useBrief();
  const shown = lines.map((line) => ({ line, event: eventOfLine(events, line) })).filter(({ event }) => event?.title);
  const missing = left.filter((item) => !isOver(item)).map(({ entryId, why }) => ({ why, event: events.find(({ id }) => id === entryId) })).filter(({ event }) => event?.title);
  return (
    <Sheet title={t.title} onClose={closeSheet}>
      <p className="text-soft">{shown.length ? t.text : t.nothing}</p>
      {shown.length > 0 && (
        <List label={t.title}>
          {shown.map(({ line, event }) => <Choice key={line.key} title={line.main} sub={words.moment(event.start)} onClick={() => openSheet({ kind: 'wrong', event, shown: line.main })} />)}
        </List>
      )}
      {missing.length > 0 && (
        <div>
          <h3 className="mb-1 font-bold">{t.missing}</h3>
          <List label={t.missing}>
            {missing.map(({ why, event }) => <Choice key={event.id} title={event.title} sub={`${words.moment(event.start)}. ${words.reason(why)}`} onClick={() => openSheet({ kind: 'wrong', event })} />)}
          </List>
        </div>
      )}
    </Sheet>
  );
};
