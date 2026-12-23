import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { attention } from '../../app/attention.js';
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

// Counts what is asked again: after an answer, and when somebody comes back to this page. Another device may have answered.
const useTurn = () => {
  const [turn, setTurn] = useState(0);
  const refresh = useCallback(() => setTurn((count) => count + 1), []);
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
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
//      family     { members, savedPlaces, canSearch, theme }, as the mirror has it: it only knows what is saved
//      revision   changes when the card can be another one
//      questions, rules  from useLoaded(), events  a list
//      openSheet  (what the sheet is about) -> void, see RuleSheet.jsx
export const useBriefData = () => {
  const texts = useTexts();
  const { saved, draft, sections, savedTimes } = useSettings();
  const { turn, refresh } = useTurn();
  // A rule is no section of the settings. It comes back when somebody goes back to an earlier state.
  const revision = [...Object.values(sections).map((section) => section.revision), savedTimes, turn].join();
  const { household: { members, savedPlaces }, theme } = saved;
  const canSearch = [saved, draft].every(({ services }) => services.llm.privacyMode !== 'local-only');
  const questions = useLoaded(fetchQuestions, revision);
  const rules = useLoaded(fetchRules, revision);
  const events = useLoaded(fetchEvents, revision).data ?? NONE;
  // The menu shows how many questions there are.
  useEffect(() => { if (questions.data) attention.set({ brief: questions.data.length }); }, [questions.data]);

  return {
    family: useMemo(() => ({ members, savedPlaces, canSearch, theme }), [members, savedPlaces, canSearch, theme]),
    words: useMemo(() => makeWords(texts, { members, savedPlaces }), [texts, members, savedPlaces]),
    answers: useAnswers(refresh),
    revision,
    questions,
    rules,
    events,
    ...useSheet(rules.data),
  };
};
