import { useEffect, useRef } from 'react';
import { api } from '../../app/api.js';
import { checkMirror, mirror } from '../../app/mirror.js';
import { useStore } from '../../settings/createStore.js';
import { settings, useSettings } from '../../settings/index.js';
import { getAt, setAt } from '../../settings/paths.js';
import { changedSections } from '../../settings/sections.js';

// { id, state, code, lastAnswerAt } as the mirror says it, or undefined before its first answer.
export const useConnection = (id) => useStore(mirror).answer?.connections?.find((one) => one.id === id);

// The row, the menu and the pages that show the same service change at once.
export const learn = (connection) => {
  const { answer } = mirror.get();
  if (answer?.connections) mirror.set({ answer: { ...answer, connections: answer.connections.map((one) => (one.id === connection.id ? connection : one)) } });
};

// After a save or another key the mirror is asked again how its services are doing.
export const useFreshState = () => {
  const { savedTimes, secrets } = useSettings();
  const isFirst = useRef(true);
  useEffect(() => {
    if (!isFirst.current) checkMirror();
    isFirst.current = false;
  }, [savedTimes, secrets]);
};

// A service is used from its first key on. A sheet leaves nothing for the bar, so this one setting is saved at once, without
// anything else that is not saved yet. When that does not work, it is a change like every other one.
export const switchOn = async (path, value) => {
  const { sections, saved } = settings.get();
  if (getAt(saved, path) === value) return;
  try {
    settings.take(await api.put('/settings', changedSections(sections, setAt(saved, path, value))));
    checkMirror();
  } catch {
    settings.set(path, value);
  }
};
