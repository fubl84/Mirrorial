import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { attention } from '../../app/attention.js';
import { mirror } from '../../app/mirror.js';
import { route } from '../../app/route.js';
import { useStore } from '../../settings/createStore.js';
import { useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { useLoaded } from '../../ui/useLoaded.js';
import { fetchEvents, fetchQuestions, fetchRules } from './briefApi.js';
import { isOfPerson } from './rules.js';
import { useAnswers } from './useAnswers.js';
import { makeWords } from './words.js';

const NONE = [];

// All that the blocks of the page share. See useBriefData().
export const BriefContext = createContext(null);
export const useBrief = () => useContext(BriefContext);

// Counts what is asked again: after an answer, when the mirror was away, and when somebody comes back to this page. Another
// device may have answered.
const useTurn = () => {
  const [turn, setTurn] = useState(0);
  const refresh = useCallback(() => setTurn((count) => count + 1), []);
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [refresh]);
  useEffect(() => {
    let before = mirror.get().status;
    return mirror.subscribe(() => {
      const { status } = mirror.get();
      if (status === 'answers' && before !== status) refresh();
      before = status;
    });
  }, [refresh]);
  return { turn, refresh };
};

// "#/brief/rule_papier" opens a rule. So the button Back of a phone closes it.
const useSheet = (rules) => {
  const [sheet, setSheet] = useState(null);
  const { parts: [id] } = useStore(route);
  const rule = rules?.find((each) => each.id === id && !isOfPerson(each));
  useEffect(() => {
    if (rule) setSheet((current) => (current?.rule?.id === id ? current : { kind: 'edit', rule }));
    if (!id) setSheet((current) => (current?.kind === 'edit' ? null : current));
    // The rule can change or go while its sheet says so.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, Boolean(rule)]);
  const close = useCallback(() => {
    setSheet(null);
    if (route.get().parts.length) window.location.replace('#/brief');
  }, []);
  return { sheet, openSheet: setSheet, closeSheet: close };
};

// -> { family, words, revision, questions, rules, events, answers, sheet, openSheet, closeSheet }
//      family     { members, savedPlaces, canSearch, theme, locale }, as the mirror has it: it only knows what is saved
//      revision   changes when the card can be another one
//      questions, rules  from useLoaded(), events  a list
//      setAnswered  (id of a question) -> void. It goes at once, and the mirror says later whether something is still open
//      openSheet  (what the sheet is about) -> void, see RuleSheet.jsx
export const useBriefData = () => {
  const texts = useTexts();
  const { saved, draft, sections, savedTimes } = useSettings();
  const { turn, refresh } = useTurn();
  // A rule is no section of the settings. It comes back when somebody goes back to an earlier state.
  const revision = [...Object.values(sections).map((section) => section.revision), savedTimes, turn].join();
  const { household: { members, savedPlaces }, theme, system: { displayLocale: locale } } = saved;
  const canSearch = [saved, draft].every(({ services }) => services.llm.privacyMode !== 'local-only');
  const asked = useLoaded(fetchQuestions, revision);
  const [answered, setAnswered] = useState({ ids: [] }); // and `of`, the list in which they stood
  const answeredHere = answered.of === asked.data ? answered.ids : [];
  const questions = { ...asked, data: asked.data?.filter(({ id }) => !answeredHere.includes(id)) };
  const rules = useLoaded(fetchRules, revision);
  const events = useLoaded(fetchEvents, revision).data ?? NONE;
  // The menu shows how many questions there are.
  const count = questions.data?.length;
  useEffect(() => { if (count !== undefined) attention.set({ brief: count }); }, [count]);

  return {
    family: useMemo(() => ({ members, savedPlaces, canSearch, theme, locale }), [members, savedPlaces, canSearch, theme, locale]),
    words: useMemo(() => makeWords(texts, { members, savedPlaces }), [texts, members, savedPlaces]),
    answers: useAnswers(refresh),
    revision,
    questions,
    setAnswered: (id) => setAnswered({ ids: [...answeredHere, id], of: asked.data }),
    rules,
    events,
    ...useSheet(rules.data),
  };
};
