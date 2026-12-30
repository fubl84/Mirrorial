export const LANGUAGES = { de: 'Deutsch', en: 'English' };

// The first of the languages that somebody has chosen in the browser and that the page knows.
export const languageOfBrowser = () => {
  const languages = globalThis.navigator?.languages ?? [];
  return languages.map((each) => each.slice(0, 2).toLowerCase()).find((each) => each in LANGUAGES) ?? 'en';
};
