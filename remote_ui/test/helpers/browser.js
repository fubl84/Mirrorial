import { existsSync } from 'node:fs';
import process from 'node:process';
import { chromium, webkit } from 'playwright-core';

// The browser of the page tests: Chrome or Chromium of this computer. Every page also has to work in WebKit, the engine of all
// browsers on iPhone and iPad.
//
//   MIRRORIAL_BROWSER=/path/to/it   another Chrome or Chromium
//   MIRRORIAL_BROWSER=webkit        after `npx playwright-core install --with-deps webkit`
//   MIRRORIAL_BROWSER=ws://...      WebKit in a container, for a computer on which it does not run:
//     docker run --rm --init --network host mcr.microsoft.com/playwright:v<version of playwright-core>-noble \
//       npx -y playwright@<the same version> run-server --port 3939 --host 127.0.0.1
//     MIRRORIAL_BROWSER=ws://127.0.0.1:3939/ npm test
const BROWSERS = ['/usr/bin/google-chrome-stable', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];

export const openBrowser = async () => {
  const wanted = process.env.MIRRORIAL_BROWSER;
  if (wanted === 'webkit') return webkit.launch();
  if (wanted?.startsWith('ws://')) return webkit.connect(wanted);
  const executablePath = wanted ?? BROWSERS.find(existsSync);
  if (!executablePath) throw new Error('No Chrome or Chromium was found. Name one with MIRRORIAL_BROWSER=/path/to/it.');
  return chromium.launch({ executablePath });
};
