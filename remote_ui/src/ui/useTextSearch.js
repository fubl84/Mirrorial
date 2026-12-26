import { useState } from 'react';
import { problemOf } from '../app/problem.js';
import { useTexts } from '../texts/index.js';
import { announce } from './announce.js';

// Asks the mirror for what somebody has typed. The person chooses one, because the first hit is often in another town.
//   ask       (text) -> Promise of the hits, each with a `label`
//   problems  { code: text } for what can only go wrong here
//   -> { search, find, forget }, search is null | { text, isBusy } | { text, hits } | { text, problem }
export const useTextSearch = (ask, problems) => {
  const { shell } = useTexts();
  const [search, setSearch] = useState(null);
  const find = async (text) => {
    if (!text || search?.isBusy) return;
    setSearch({ text, isBusy: true });
    try {
      const hits = await ask(text);
      setSearch({ text, hits });
      announce(hits.length ? shell.place.found(hits.length) : shell.place.notFound(text));
    } catch (error) {
      setSearch({ text, problem: problemOf(error, problems) });
      announce(problemOf(error, problems));
    }
  };
  return { search, find, forget: () => setSearch(null) };
};
