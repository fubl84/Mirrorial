import { useMemo } from 'react';
import { useSettings } from '../settings/index.js';
import { namesFor } from '../settings/words.js';
import { useTexts } from '../texts/index.js';

// { id: name } of everything that a change can be about.
export const useNames = () => {
  const { saved, draft, names } = useSettings();
  const texts = useTexts();
  return useMemo(() => namesFor({ saved, draft, names }, texts), [saved, draft, names, texts]);
};
