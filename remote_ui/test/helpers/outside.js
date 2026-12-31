import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, request as ask } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { SIZES } from './site.js';

// What stands outside of the house: the real relay, and in front of it a web server that gives out the page for the phones, with the
// rules for it that relay/server/ gives to a real one.

export const WORD = 'a-word-only-for-tests';

// The relay needs node:sqlite. Without it these tests are left out, except where they have to run (.github/workflows/ci.yml).
const loadRelay = () => import('../../../relay/server.js').catch((error) => {
  if (process.env.MIRRORIAL_NEEDS_RELAY || error.code !== 'ERR_UNKNOWN_BUILTIN_MODULE') throw error;
  return null;
});
const relayModule = await loadRelay();
export const skip = relayModule ? false : 'the relay needs Node 24';

const file = (path) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));
const POLICY = /contentSecurityPolicy: "(.*)"/.exec(readFileSync(file('relay/server/traefik/notes.yml'), 'utf8'))[1];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };

// -> { folder, remove }
export const buildPhonePage = async () => {
  const folder = mkdtempSync(join(tmpdir(), 'mirrorial-phone-'));
  process.chdir(file('remote_ui')); // Tailwind looks for its files from here
  await build({ configFile: file('remote_ui/phone/vite.config.js'), logLevel: 'error', build: { outDir: folder } });
  return { folder, remove: () => rmSync(folder, { recursive: true, force: true }) };
};

//   -> { url, server, trouble, asked, close }
//        server   what somebody types on the settings page
//        trouble  { isDown, losesAnswers: count }, only for the browser. The mirror goes on
//                 { isGone }, only for the mirror
//        cutMirror  () -> the mirror is gone in the middle of its waiting question, as without power
export const startOutside = async (folder, limits) => {
  const relay = relayModule.createRelay({ file: ':memory:', word: WORD, limits });
  const port = await relay.listen(0);
  const outside = { trouble: {}, asked: [] };
  const mirrorSockets = new Set();
  outside.cutMirror = () => {
    outside.trouble.isGone = true;
    mirrorSockets.forEach((socket) => socket.destroy());
    mirrorSockets.clear();
  };
  const front = createServer((request, response) => {
    const isBrowser = request.headers['user-agent']?.includes('Mozilla');
    if (isBrowser && outside.trouble.isDown) return request.socket.destroy();
    if (request.url.startsWith('/1/')) {
      if (isBrowser) outside.asked.push(request.url);
      else mirrorSockets.add(request.socket);
      if (!isBrowser && outside.trouble.isGone) return request.socket.destroy();
      const asked = ask({ host: '127.0.0.1', port, method: request.method, path: request.url, headers: { ...request.headers, 'x-forwarded-for': isBrowser ? '192.0.2.1' : '192.0.2.2' } }, (answer) => {
        if (isBrowser && outside.trouble.losesAnswers) {
          outside.trouble.losesAnswers -= 1;
          return request.socket.destroy();
        }
        response.writeHead(answer.statusCode, answer.headers);
        return answer.pipe(response);
      }).on('error', () => response.destroy());
      response.on('close', () => asked.destroy());
      return request.pipe(asked);
    }
    const path = request.url === '/' ? '/index.html' : request.url;
    try {
      const content = readFileSync(join(folder, path));
      response.writeHead(200, { 'Content-Type': TYPES[extname(path)], 'Content-Security-Policy': POLICY, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
      return response.end(content);
    } catch {
      return response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => { front.listen(0, '127.0.0.1', resolve); });
  const url = `http://127.0.0.1:${front.address().port}`;
  return Object.assign(outside, {
    url,
    server: `${url}/#${WORD}`,
    close: async () => {
      front.closeAllConnections();
      await new Promise((resolve) => { front.close(resolve); });
      await relay.close();
    },
  });
};

const AGENTS = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
};
const ONLY_HERE = { server: 'http://127.0.0.1:9', bypass: '127.0.0.1,localhost' };
// A phone. What it keeps goes with its context.
//   -> { context, open(address) -> page }
export const takePhone = async (browser, { kind = 'android', language = 'en', isOnHomeScreen = false, ...more } = {}) => {
  const context = await browser.newContext({ viewport: SIZES.phone, locale: language === 'de' ? 'de-DE' : 'en-GB', timezoneId: 'Europe/Berlin', hasTouch: true, isMobile: true, userAgent: AGENTS[kind], proxy: ONLY_HERE, ...more });
  context.setDefaultTimeout(8000);
  if (isOnHomeScreen) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true }));
  return {
    context,
    open: async (address) => {
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (error) => problems.push(String(error)));
      page.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push(message.text()); });
      await page.goto(address);
      return Object.assign(page, { problems });
    },
  };
};
