import { mirror } from '../../app/mirror.js';
import { uprightSize } from '../../mirror/bridge.js';
import { useStore } from '../../settings/createStore.js';
import { useSettings } from '../../settings/index.js';

// How the mirror hangs, by the settings that are saved.
// -> 'landscape' or 'portrait'
export const useSide = () => {
  const { saved } = useSettings();
  const { width, height } = uprightSize(useStore(mirror).answer?.mirror, saved.system.rotation);
  return width > height ? 'landscape' : 'portrait';
};
