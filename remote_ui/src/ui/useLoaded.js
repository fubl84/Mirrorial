import { useCallback, useEffect, useRef, useState } from 'react';
import { problemOf } from '../pages/brief/briefApi';

// Loads something from the mirror, and again when `revision` changes. Until the new answer is there the old one stays.
//   load  has to stay the same function as long as it asks for the same thing
export const useLoaded = (load, revision) => {
  const [state, setState] = useState({ data: null, problem: '', loading: true });
  const turns = useRef(0);

  const reload = useCallback(async () => {
    turns.current += 1;
    const turn = turns.current;
    const isLatest = () => turn === turns.current;
    setState((current) => ({ ...current, loading: true }));
    try {
      const data = await load();
      if (isLatest()) setState({ data, problem: '', loading: false });
    } catch (error) {
      if (isLatest()) setState((current) => ({ ...current, problem: problemOf(error), loading: false }));
    }
  }, [load]);

  useEffect(() => { reload(); }, [reload, revision]);

  return { ...state, reload };
};
