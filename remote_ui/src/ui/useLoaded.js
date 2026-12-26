import { useCallback, useEffect, useRef, useState } from 'react';
import { problemOf } from '../app/problem.js';

// Loads something from the mirror, and again when `revision` changes. Until the new answer is there the old one stays.
//   load   has to stay the same function as long as it asks for the same thing
//   words  { code: text } for what can only go wrong here
export const useLoaded = (load, revision, words) => {
  const [state, setState] = useState({ data: null, problem: '', loading: true });
  const turns = useRef(0);
  const latestWords = useRef(words);
  latestWords.current = words;

  const reload = useCallback(async () => {
    turns.current += 1;
    const turn = turns.current;
    const isLatest = () => turn === turns.current;
    setState((current) => ({ ...current, loading: true }));
    try {
      const data = await load();
      if (isLatest()) setState({ data, problem: '', loading: false });
    } catch (error) {
      if (isLatest()) setState((current) => ({ ...current, problem: problemOf(error, latestWords.current), loading: false }));
    }
  }, [load]);

  useEffect(() => { reload(); }, [reload, revision]);

  return { ...state, reload };
};
