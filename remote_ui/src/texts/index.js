import { createStore, useStore } from '../settings/createStore.js';
import { makeFormat } from './format.js';
import briefDe from './brief.de.js';
import briefEn from './brief.en.js';
import connectionsDe from './connections.de.js';
import connectionsEn from './connections.en.js';
import homeDe from './home.de.js';
import homeEn from './home.en.js';
import mirrorDe from './mirror.de.js';
import mirrorEn from './mirror.en.js';
import modulesDe from './modules.de.js';
import modulesEn from './modules.en.js';
import peopleDe from './people.de.js';
import peopleEn from './people.en.js';
import pictureDe from './picture.de.js';
import pictureEn from './picture.en.js';
import shellDe from './shell.de.js';
import shellEn from './shell.en.js';
import systemDe from './system.de.js';
import systemEn from './system.en.js';

// The words of the page in German and English. One file for each page and language, and `shell` for what every page has.
//   title, sub  of the page
//   settings    { label: words }, the labels of settings/homes.js
//   short       { label: words }, where the label is too long for "Ben: birthday"
//   choices     { label: { value: words } }, what a field with this label offers, in this order
//   names       { id: name } of what stands on the page and has no name in the settings
// A sentence with a value in it is a function.
export const TEXTS = {
  en: { shell: shellEn, home: homeEn, mirror: mirrorEn, modules: modulesEn, brief: briefEn, people: peopleEn, connections: connectionsEn, system: systemEn, picture: pictureEn, format: makeFormat('en') },
  de: { shell: shellDe, home: homeDe, mirror: mirrorDe, modules: modulesDe, brief: briefDe, people: peopleDe, connections: connectionsDe, system: systemDe, picture: pictureDe, format: makeFormat('de') },
};
export const LANGUAGES = { de: 'Deutsch', en: 'English' };

const KEPT = 'mirrorial.language';
const ofBrowser = () => {
  const languages = globalThis.navigator?.languages ?? [];
  return languages.map((each) => each.slice(0, 2).toLowerCase()).find((each) => each in LANGUAGES) ?? 'en';
};
const kept = () => {
  try { return globalThis.localStorage?.getItem(KEPT); } catch { return null; }
};
const show = (language) => { if (globalThis.document) document.documentElement.lang = language; };

const store = createStore({ language: kept() in LANGUAGES ? kept() : ofBrowser() });
show(store.get().language);

// The language of this page on this device. It is no setting of the mirror, so it counts at once.
export const useLanguage = () => useStore(store).language;
export const setLanguage = (language) => {
  try { window.localStorage.setItem(KEPT, language); } catch { /* it counts until the page is closed */ }
  show(language);
  store.set({ language });
};

export const useTexts = () => TEXTS[useLanguage()];
export const textsNow = () => TEXTS[store.get().language];
