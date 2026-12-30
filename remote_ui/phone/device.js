// What kind of phone this is.

const { userAgent = '', maxTouchPoints = 0 } = globalThis.navigator ?? {};
const kindOf = () => {
  if (/iPhone|iPod/.test(userAgent)) return 'iphone';
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'ipad'; // an iPad says that it is a Mac
  return /Android/.test(userAgent) ? 'android' : 'other';
};
export const device = kindOf();
export const isApple = device === 'iphone' || device === 'ipad';

// Opened from the Home Screen. On an iPhone this is another place than Safari: what the one keeps, the other does not see.
export const isOnHomeScreen = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
