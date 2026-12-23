import { useCallback, useState } from 'react';
import { problemOf } from '../pages/brief/briefApi';

const IDLE = { busy: '', problem: '', outcome: null };

// Runs one action at a time.
//   busy     what is running, '' = nothing
//   outcome  what the last action answered with, until the next one or until close()
export const useRun = () => {
  const [state, setState] = useState(IDLE);

  const run = useCallback(async (what, action) => {
    setState({ ...IDLE, busy: what });
    try {
      const outcome = await action();
      setState({ ...IDLE, outcome });
    } catch (error) {
      setState({ ...IDLE, problem: problemOf(error) });
    }
  }, []);
  const setProblem = useCallback((problem) => setState((current) => ({ ...current, problem })), []);
  const close = useCallback(() => setState(IDLE), []);

  return { ...state, run, setProblem, close };
};
