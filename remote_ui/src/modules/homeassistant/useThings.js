import { useCallback, useEffect } from 'react';
import { api } from '../../app/api.js';
import { settings, useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { useLoaded } from '../../ui/useLoaded.js';

const EVERY = 30 * 1000; // as the mirror itself

// What Home Assistant says about some things, or about everything that it knows.
//   ids  with commas between them, '' = everything, null = nothing
//   -> { things: [thing] or null, askedFor: the ids, problem: a text or '', isAsking, reload }
const useAnswer = (ids) => {
  const { problems } = useTexts().modules.tiles;
  const { secrets } = useSettings(); // another key can lead to another house
  const load = useCallback(async () => {
    if (ids === null) return { ids: '', things: [] };
    try {
      const { entities } = await api.get('/ha/entities', { params: { ids: ids || undefined }, isByItself: true });
      settings.learnNames(Object.fromEntries(entities.map(({ id, name }) => [id, name]))); // for the bar that says what is not saved
      return { ids, things: entities };
    } catch (error) {
      if (problems[error.code]) return { things: null, code: error.code };
      throw error;
    }
  }, [ids, problems]);
  const { data, problem, loading, reload } = useLoaded(load, secrets);
  return { things: data?.things ?? null, askedFor: data?.ids ?? '', problem: problem || problems[data?.code] || '', isAsking: loading, reload };
};

export const useWholeHouse = () => useAnswer('');

// The values of the tiles, again and again while somebody looks at them.
//   -> { thingOf(id) -> thing, null when Home Assistant does not know it, undefined without an answer,
//        originOf(id) -> its name in Home Assistant, also the last one from before Home Assistant went silent, or undefined
//        isConnected: undefined when nothing was asked, problem, isAsking, reload }
export const useThings = (ids) => {
  const { things, askedFor, ...answer } = useAnswer([...ids].sort().join(',') || null); // another order asks for the same
  const { reload } = answer;
  const { names } = useSettings();
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === 'visible') reload(); }, EVERY);
    return () => clearInterval(timer);
  }, [reload]);
  const known = new Map([...askedFor.split(',').map((id) => [id, null]), ...(things ?? []).map((thing) => [thing.id, thing])]);
  const isConnected = answer.problem ? false : (Boolean(things && askedFor) || undefined);
  return { ...answer, isConnected, thingOf: (id) => (things ? known.get(id) : undefined), originOf: (id) => names[id] };
};
