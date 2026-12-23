import { useStore } from '../settings/createStore.js';
import { said } from './announce.js';

// The one place that is read out. A sheet makes the page behind it silent, so it has a copy.
export const Announce = () => <p role="status" className="sr-only">{useStore(said).text}</p>;
