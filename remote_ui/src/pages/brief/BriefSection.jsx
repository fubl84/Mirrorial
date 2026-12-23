import { useEffect, useMemo, useRef, useState } from 'react';
import { AiModel } from '../connections/AiModel';
import { fetchEvents, fetchRules, fetchSources } from './briefApi';
import { BriefView } from './BriefView';
import { CalendarRoles } from '../people/CalendarRoles';
import { Questions } from './Questions';
import { RuleList } from './RuleList';
import { RuleSheet } from './RuleSheet';
import { Sources } from '../connections/Sources';
import { useAnswers } from './useAnswers';
import { useLoaded } from '../../ui/useLoaded';
import { WhatToShow } from './WhatToShow';

const NONE = [];

// The page of the daily brief.
//   config, household  from useDraft(): what is saved, and what is on the page
//   calendars          from useLoaded()
//   questions          from useLoaded(), the menu counts them too
//   revision           changes when something was saved that can change the card
//   adopt              ({ eventHintRules, household? }) -> void, what the mirror has now
export const BriefSection = ({ config, household, calendars, questions, revision, adopt, onLines, onOpenMember, onOpenCalendars, onOpenKeys }) => {
  const [sheet, setSheet] = useState(null);
  const events = useLoaded(fetchEvents, revision).data ?? NONE;
  const rules = useLoaded(fetchRules, revision);
  const sources = useLoaded(fetchSources, revision);
  const { theme, services, system } = config.saved;
  const { members, savedPlaces } = household.saved;
  const canSearch = services.llm.privacyMode !== 'local-only';
  // The mirror only knows what is saved, so answers are about the saved family.
  const family = useMemo(() => ({ members, savedPlaces, canSearch, accent: theme.accentColor }), [members, savedPlaces, canSearch, theme.accentColor]);
  const answers = useAnswers({ family, adopt });

  // After an answer the question that opened the sheet is gone. The keyboard then goes on at the start of the page.
  const page = useRef(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !sheet && document.activeElement === document.body) page.current.focus();
    wasOpen.current = Boolean(sheet);
  }, [sheet]);

  return (
    <>
      <div ref={page} tabIndex={-1} className="space-y-6 outline-none">
        <Questions questions={questions} events={events} family={family} answers={answers} onMore={setSheet} />
        <BriefView
          revision={revision}
          events={events}
          rules={rules.data ?? NONE}
          family={family}
          defaultLocale={system.displayLocale === 'en' ? 'en' : 'de'}
          answers={answers}
          onWrong={setSheet}
        />
        <CalendarRoles
          calendars={calendars}
          household={household.draft}
          context={services.context}
          onChange={household.change}
          onOpenCalendars={onOpenCalendars}
          onOpenMembers={() => onOpenMember()}
        />
        <RuleList rules={rules} family={family} answers={answers} onSheet={setSheet} onOpenMember={onOpenMember} />
        <WhatToShow config={config.draft} onChange={config.change} onLines={onLines} />
        <Sources sources={sources} onOpenKeys={onOpenKeys} />
        <AiModel
          llmConfig={config.draft.services.llm}
          onChange={(field, value) => config.change((draft) => {
            draft.services.llm[field] = value;
            return draft;
          })}
          onSwitched={(model) => config.adopt((saved) => ({ ...saved, services: { ...saved.services, llm: { ...saved.services.llm, model } } }))}
        />
      </div>
      {sheet && (
        <RuleSheet
          about={sheet}
          family={family}
          rules={rules.data ?? NONE}
          events={events}
          onSave={answers.save}
          onDelete={answers.remove}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );
};
