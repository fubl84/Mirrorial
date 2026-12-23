import { useCallback, useSyncExternalStore } from 'react';

export const WIDE = '(min-width: 768px)'; // a tablet or a computer
export const VERY_WIDE = '(min-width: 1000px)';

export const useMedia = (query) => useSyncExternalStore(
  useCallback((onChange) => {
    const list = window.matchMedia(query);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query]),
  () => window.matchMedia(query).matches,
);
