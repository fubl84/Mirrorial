import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// Rules that hold for every page (ADMIN.md, section 10). Each takes a page in the state that is to be checked, so a test of
// a page opens its rows and sheets and then calls checkRules().

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// A1
export const checkAxe = async (page, where) => {
  // Half way to its colour a button has too little contrast.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((each) => each instanceof window.CSSTransition).map((each) => each.finished)));
  await page.evaluate(AXE);
  const found = await page.evaluate((values) => globalThis.axe.run(document, { runOnly: { type: 'tag', values }, resultTypes: ['violations'] }), TAGS);
  assert.deepEqual(found.violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html.slice(0, 160)).join(' | ')}`), [], `A1 ${where}`);
};

// A2. A handle has data-handle and 24 px, a link inside a sentence has the height of its line.
export const checkTargets = async (page, where) => {
  const small = await page.evaluate(() => {
    const root = document.querySelector('dialog[open]') ?? document.body;
    return [...root.querySelectorAll('button, a[href], input, select, textarea, summary, [role=switch]')]
      .filter((element) => element.checkVisibility({ visibilityProperty: true }) && !element.matches('p a'))
      .map((element) => {
        const { width, height } = element.getBoundingClientRect();
        return { what: element.outerHTML.slice(0, 160), least: element.matches('[data-handle]') ? 24 : 44, width: Math.round(width * 10) / 10, height: Math.round(height * 10) / 10 };
      })
      .filter(({ width, height, least }) => width < least || height < least);
  });
  assert.deepEqual(small, [], `A2 ${where}`);
};

// A3
export const checkWidth = async (page, where) => {
  const { width, content, cut } = await page.evaluate(() => {
    const edgeOf = (node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getBoundingClientRect().right;
    };
    const texts = (element) => [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    // A text that is wider than its box is cut, or lies over what stands beside it.
    const isCut = (element) => {
      const { display, overflowY } = getComputedStyle(element);
      return (display !== 'inline' && texts(element).some((node) => edgeOf(node) > element.getBoundingClientRect().right + 1))
        || (overflowY === 'hidden' && element.scrollHeight > element.clientHeight + 1);
    };
    return {
      width: document.documentElement.clientWidth, // innerWidth grows on a phone together with a page that is too wide
      content: document.documentElement.scrollWidth,
      cut: [...document.body.querySelectorAll('*')]
        .filter((element) => texts(element).length > 0 && element.checkVisibility() && !element.matches('.sr-only, select, script, style') && !element.closest('[data-may-cut]') && isCut(element))
        .map((element) => element.outerHTML.slice(0, 160)),
    };
  });
  assert.ok(content <= width, `A3 ${where}: ${content} px in a window of ${width} px`);
  assert.deepEqual(cut, [], `A3 ${where}`);
};

// Chrome offers to keep what is typed into a field for passwords, and later gives it to whoever holds the device. No test can see
// that, because a browser without a window does not do it.
const checkNotKept = async (page, where) => {
  assert.equal(await page.locator('input[type=password], input[autocomplete$=password]').count(), 0, `a browser would keep what is typed, ${where}`);
};

// A5. Goes through the whole page with the Tab key.
export const checkFocus = async (page, where) => {
  await page.answered?.(); // what comes late can move everything
  await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
  const seen = new Set();
  let last;
  for (let count = 0; count < 200; count += 1) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(async () => {
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      element.dataset.turn ??= String(Math.random());
      // WebKit scrolls a moment after the key.
      let box = element.getBoundingClientRect();
      for (let still = 0; still < 3;) {
        await new Promise((resolve) => { requestAnimationFrame(resolve); });
        const now = element.getBoundingClientRect();
        still = now.top === box.top ? still + 1 : 0;
        box = now;
      }
      // What cannot be seen itself shows it at its label.
      const { outlineStyle, outlineWidth } = getComputedStyle(getComputedStyle(element).opacity === '0' ? element.closest('label') : element);
      const under = [...document.querySelectorAll('[data-over-page]')].filter((bar) => !bar.contains(element) && bar.checkVisibility()).map((bar) => bar.getBoundingClientRect())
        .filter((bar) => box.top < bar.bottom && box.bottom > bar.top && box.left < bar.right && box.right > bar.left);
      return {
        turn: element.dataset.turn,
        what: element.outerHTML.slice(0, 160),
        hasOutline: outlineStyle !== 'none' && parseFloat(outlineWidth) >= 2,
        isUnder: under.length > 0,
        isOutside: box.bottom <= 0 || box.top >= window.innerHeight,
      };
    });
    // A field for a day has several stops of its own.
    if (!focus || focus.turn === last) continue;
    if (seen.has(focus.turn)) break;
    seen.add(focus.turn);
    last = focus.turn;
    assert.ok(focus.hasOutline, `A5 ${where}: no outline at ${focus.what}`);
    assert.ok(!focus.isUnder, `A5 ${where}: the bar or the menu lies over ${focus.what}`);
    assert.ok(!focus.isOutside, `A5 ${where}: out of view ${focus.what}`);
  }
  assert.ok(seen.size > 5, `A5 ${where}: the Tab key reaches only ${seen.size} elements`);
  return seen.size;
};

// A9. What is amber or green has words. An icon or a dot alone is not enough.
export const checkColorHasWords = async (page, where) => {
  const alone = await page.evaluate(() => {
    const [amber, green] = ['rgb(251, 197, 102)', 'rgb(123, 227, 177)'];
    const isMark = (element) => {
      const { color, backgroundColor } = getComputedStyle(element);
      return [amber, green].includes(backgroundColor) || (element.matches('svg') && [amber, green].includes(color));
    };
    const words = (element) => (element.closest('p, li, a, button, section, span:has(> span), div')?.textContent ?? '').trim();
    return [...document.body.querySelectorAll('span, svg')].filter((element) => element.checkVisibility() && isMark(element) && !words(element)).map((element) => element.outerHTML.slice(0, 160));
  });
  assert.deepEqual(alone, [], `A9 ${where}`);
};

// A12. Only for a page that was opened with reducedMotion: 'reduce'.
export const checkCalm = async (page, where) => {
  const moving = await page.evaluate(() => [...document.querySelectorAll('*')].filter((element) => {
    const { animationDuration, transitionDuration } = getComputedStyle(element);
    return `${animationDuration},${transitionDuration}`.split(',').some((time) => parseFloat(time) > 0.01);
  }).map((element) => element.outerHTML.slice(0, 160)));
  assert.deepEqual(moving, [], `A12 ${where}`);
};

// A13
export const checkTitle = async (page, where, { title, language }) => {
  const found = await page.evaluate(() => ({ title: document.title, language: document.documentElement.lang, headings: document.querySelectorAll('h1').length }));
  assert.deepEqual(found, { title: `${title} - Mirrorial`, language, headings: 1 }, `A13 ${where}`);
};

export const checkRules = async (page, where) => {
  await checkNotKept(page, where);
  await checkAxe(page, where);
  await checkTargets(page, where);
  await checkWidth(page, where);
  await checkColorHasWords(page, where);
  assert.deepEqual(page.problems, [], `the browser complains: ${where}`);
};
