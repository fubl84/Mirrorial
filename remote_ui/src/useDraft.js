import { useCallback, useMemo, useState } from 'react';
import { isSame, mergeChanges } from './settings/merge';

// A form keeps two copies: `saved` as the backend has it, `draft` as it is on the page.
export const useDraft = (initial) => {
  const [{ saved, draft }, setState] = useState({ saved: initial, draft: initial });

  // updater: gets a copy of the draft that it may change, and returns the new draft
  const change = useCallback((updater) => {
    setState((current) => ({ ...current, draft: updater(structuredClone(current.draft)) }));
  }, []);

  // The backend has something new. What was changed on the page since `sent` stays.
  const adopt = useCallback((next, sent) => {
    setState((current) => {
      const stored = typeof next === 'function' ? next(current.saved) : next;
      return { saved: stored, draft: mergeChanges(sent ?? current.saved, current.draft, stored).merged };
    });
  }, []);

  const discard = useCallback(() => setState((current) => ({ ...current, draft: current.saved })), []);

  const isChanged = useMemo(() => !isSame(saved, draft), [saved, draft]);
  return { saved, draft, change, adopt, discard, isChanged };
};
