import { useCallback, useEffect, useState } from 'react';
import { api } from '../../app/api.js';
import { useSettings } from '../../settings/index.js';
import { useLoaded } from '../../ui/useLoaded.js';
import { questionOf } from './ways.js';

const A_MOMENT = 1000;

// The present times of the ways. They are asked for as soon as nobody goes on choosing, and again when something was saved.
//   -> { timeOf(way) -> answer or null while it is not there yet, problem, reload }
export const useWayTimes = (ways) => {
  const { saved } = useSettings();
  const now = JSON.stringify(questionOf(ways));
  const [question, setQuestion] = useState(now);
  useEffect(() => {
    const timer = setTimeout(() => setQuestion(now), A_MOMENT);
    return () => clearTimeout(timer);
  }, [now]);

  const load = useCallback(async () => {
    const items = JSON.parse(question);
    if (items.length === 0) return {};
    const answer = await api.post('/display/travel-time', { items }, { isByItself: true });
    return Object.fromEntries(items.map((item, index) => [JSON.stringify(item), answer.items[index]]));
  }, [question]);
  const { data, problem, reload } = useLoaded(load, saved);
  // The time of a way that was changed since is the one of another way.
  return { timeOf: (way) => data?.[JSON.stringify(questionOf([way])[0])] ?? null, problem, reload };
};
