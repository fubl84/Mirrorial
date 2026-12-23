import { useEffect, useRef } from 'react';
import { checkMirror, mirror } from '../../app/mirror.js';
import { useStore } from '../../settings/createStore.js';
import { useSettings } from '../../settings/index.js';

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
