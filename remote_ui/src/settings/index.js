import { api } from '../app/api.js';
import { useTexts } from '../texts/index.js';
import { typeAt } from './changes.js';
import { createSettings } from './createSettings.js';
import { useStore } from './createStore.js';
import { homeOf } from './homes.js';
import { getAt } from './paths.js';
import { labelOf } from './words.js';

// A window without storage keeps the draft until it is closed.
const storageOfTab = () => {
  try { return window.sessionStorage; } catch { return null; }
};

// The settings of this page. What they are and can do stands in createSettings.js.
export const settings = createSettings({ api, storage: storageOfTab() });
export const useSettings = () => useStore(settings);

const NONE = { value: undefined, isChanged: false };

// One setting: what stands in the draft, what it is called, and whether it is saved. Without a path nothing.
//   -> { value, set, name, label, isChanged, error: code, key, address, page }. `name` is the label in homes.js, `label` its words
export const useSetting = (path) => {
  const { draft, saved, changes, errors } = useSettings();
  const texts = useTexts();
  if (!path) return NONE;
  const homeAt = (other) => homeOf(other, typeAt(draft, other) ?? typeAt(saved, other));
  const home = homeAt(path);
  return {
    ...home,
    value: getAt(draft, path),
    set: (value) => settings.set(path, value),
    name: home.label,
    label: labelOf(home, texts),
    isChanged: changes.some(({ key }) => key === home.key),
    error: errors.find((each) => homeAt(each.path).key === home.key)?.code,
  };
};

// Whether something at an address or below it is not saved, for example in the row of a person.
export const useIsChangedAt = (address) => useSettings().changes.some((change) => change.address === address || change.address.startsWith(`${address}/`));
