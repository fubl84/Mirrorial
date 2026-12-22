// The blind comparison as one HTML file: no server, no network. Which text is from the model is in the file, and shown
// only at the end.

const STYLE = `
:root { color-scheme: dark; --ink: #f4f4f2; --dim: #a5a5a0; --line: #3a3a38; --mark: #f0b64a; }
* { box-sizing: border-box; margin: 0; }
body { background: #161615; color: var(--ink); font: 17px/1.45 system-ui, sans-serif; padding: 16px 16px 32px; }
main { max-width: 34rem; margin: 0 auto; }
h1 { font-size: 1.25rem; line-height: 1.3; margin-bottom: .5rem; }
p { color: var(--dim); margin-bottom: 1rem; }
.top { display: flex; justify-content: space-between; align-items: baseline; color: var(--dim); font-size: .9rem; margin-bottom: 12px; }
.letter { color: var(--dim); font-size: .95rem; margin: 0 0 6px; }
.mirror { background: #000; border: 1px solid var(--line); border-radius: 12px; padding: 16px; margin-bottom: 16px; }
.mirror div + div { margin-top: 12px; }
.mirror b { display: block; font-weight: 500; font-size: 1.2rem; line-height: 1.3; overflow-wrap: anywhere; }
.mirror small { display: block; font-size: 1rem; line-height: 1.35; color: #cfcfca; overflow-wrap: anywhere; }
.mirror .note { color: var(--dim); }
button { font: inherit; color: var(--ink); background: #2a2a28; border: 1px solid #55554f; border-radius: 10px; min-height: 52px; padding: 8px 12px; cursor: pointer; }
button:active { background: #3d3d3a; }
button:focus-visible { outline: 3px solid var(--mark); outline-offset: 2px; }
button.quiet { background: none; border: 0; color: var(--dim); min-height: 44px; padding: 4px 8px; text-decoration: underline; }
.votes { display: grid; gap: 10px; grid-template-columns: 1fr 1fr; }
.votes .same { grid-column: 1 / -1; }
.more { display: flex; justify-content: space-between; margin-top: 12px; }
table { width: 100%; border-collapse: collapse; margin: 12px 0 20px; }
th, td { text-align: right; padding: 8px 4px; border-bottom: 1px solid var(--line); }
th { color: var(--dim); font-weight: 400; font-size: .9rem; }
th:first-child, td:first-child { text-align: left; }
article { border-top: 1px solid var(--line); padding-top: 16px; margin-top: 16px; }
article h2 { font-size: 1rem; font-weight: 500; margin-bottom: 10px; }
article .chosen { border-color: var(--mark); }
ul { padding-left: 1.2rem; margin-bottom: 12px; }
textarea { width: 100%; height: 6rem; background: #000; color: var(--dim); border: 1px solid var(--line); border-radius: 10px; padding: 8px; font: .85rem ui-monospace, monospace; }
`;

// Runs in the browser of the reader.
const page = ({ id, model, pairs, neededPairs, neededShare }) => {
  const main = document.querySelector('main');
  const WAYS = { join: 'Joined by the model', write: 'Written by the model' };
  const el = (tag, attributes = {}, ...children) => {
    const element = Object.assign(document.createElement(tag), attributes);
    element.append(...children.filter((child) => child !== null && child !== ''));
    return element;
  };
  const show = (...children) => {
    main.replaceChildren(...children);
    window.scrollTo(0, 0);
  };

  // The answers stay when the page is closed, where the browser allows it.
  const store = (action) => { try { return action(window.localStorage); } catch (error) { return null; } };
  let votes = JSON.parse(store((storage) => storage.getItem(id)) || '{}');
  const save = () => store((storage) => storage.setItem(id, JSON.stringify(votes)));

  const card = ({ lines, note }, className = '') => el('div', { className: `mirror ${className}`, lang: 'de' },
    ...lines.map(({ text, more }) => el('div', {}, el('b', { textContent: text }), more ? el('small', { textContent: more }) : null)),
    note ? el('div', {}, el('small', { className: 'note', textContent: note })) : null);
  const sideOf = (pair, letter) => ((letter === 'A') === pair.isModelA ? pair.model : pair.software);
  const winnerOf = (pair) => {
    if (votes[pair.id] === 'same') return 'same';
    return (votes[pair.id] === 'A') === pair.isModelA ? 'model' : 'software';
  };

  const ask = (index) => {
    const pair = pairs[index];
    if (!pair) return finish();
    const vote = (value) => () => {
      votes[pair.id] = value;
      save();
      ask(index + 1);
    };
    const side = (letter) => [el('p', { className: 'letter', textContent: letter }), card(sideOf(pair, letter))];
    show(
      el('div', { className: 'top' }, el('span', { textContent: 'Which one is better on the mirror?' }), el('span', { textContent: `${index + 1} / ${pairs.length}` })),
      ...side('A'),
      ...side('B'),
      el('div', { className: 'votes' },
        el('button', { type: 'button', textContent: 'A is better', onclick: vote('A') }),
        el('button', { type: 'button', textContent: 'B is better', onclick: vote('B') }),
        el('button', { type: 'button', className: 'same', textContent: 'Same', onclick: vote('same') })),
      el('div', { className: 'more' },
        index > 0 ? el('button', { type: 'button', className: 'quiet', textContent: 'Back', onclick: () => ask(index - 1) }) : el('span'),
        index > 0 ? el('button', { type: 'button', className: 'quiet', textContent: 'Stop and show the result', onclick: finish }) : el('span')),
    );
    return undefined;
  };

  const finish = () => {
    const voted = pairs.filter((pair) => votes[pair.id]);
    const rows = Object.keys(WAYS).filter((way) => pairs.some((pair) => pair.way === way)).map((way) => {
      const own = voted.filter((pair) => pair.way === way);
      const count = (winner) => own.filter((pair) => winnerOf(pair) === winner).length;
      const share = own.length ? Math.round((100 * count('model')) / own.length) : 0;
      return { way, total: own.length, model: count('model'), software: count('software'), same: count('same'), share, wins: own.length >= neededPairs && share >= neededShare };
    });
    const cell = (textContent, tag = 'td') => el(tag, { textContent: `${textContent}` });
    const result = { id, model, result: rows, votes: Object.fromEntries(voted.map((pair) => [pair.id, winnerOf(pair)])) };
    const copied = el('textarea', { readOnly: true, value: JSON.stringify(result), ariaLabel: 'The result as text' });
    show(
      el('h1', { textContent: 'The result' }),
      el('p', { textContent: `${voted.length} of ${pairs.length} pairs compared. The model was ${model}. It would be used on the mirror if you preferred it in ${neededShare} % of at least ${neededPairs} pairs, and if nothing it wrote was untrue.` }),
      el('table', {}, el('thead', {}, el('tr', {}, ...['', 'Model better', 'Software better', 'Same', 'For the model'].map((text) => cell(text, 'th')))),
        el('tbody', {}, ...rows.map((row) => el('tr', {}, cell(WAYS[row.way]), cell(row.model), cell(row.software), cell(row.same), cell(`${row.share} %`))))),
      ...rows.map((row) => el('p', { textContent: `${WAYS[row.way]}: ${row.wins ? 'you prefer it. Please read below what it left out or added.' : (row.total < neededPairs && 'too few pairs for a verdict.') || 'not preferred often enough. The text of the software stays.'}` })),
      el('p', { textContent: 'To pass the result on, copy this text:' }),
      copied,
      el('div', { className: 'more' },
        el('button', { type: 'button', textContent: 'Copy', onclick: ({ target }) => {
          copied.select();
          const done = () => { target.textContent = 'Copied'; };
          if (navigator.clipboard) navigator.clipboard.writeText(copied.value).then(done, () => {});
          else if (document.execCommand('copy')) done();
        } }),
        el('button', { type: 'button', className: 'quiet', textContent: 'Start again', onclick: () => { votes = {}; save(); ask(0); } })),
      ...voted.map((pair) => {
        const winner = winnerOf(pair);
        const differences = [['left out', pair.differences.dropped], ['added', pair.differences.added], ['changed', pair.differences.changed]].filter(([, list]) => list.length);
        return el('article', {},
          el('h2', { textContent: `${pair.id}. ${{ model: 'You preferred the model', software: 'You preferred the software', same: 'Same for you' }[winner]}` }),
          el('p', { className: 'letter', textContent: 'Software' }), card(pair.software, winner === 'software' ? 'chosen' : ''),
          el('p', { className: 'letter', textContent: WAYS[pair.way] }), card(pair.model, winner === 'model' ? 'chosen' : ''),
          differences.length ? el('ul', {}, ...differences.map(([what, list]) => el('li', { textContent: `Words the model ${what}: ${list.join(', ')}` }))) : null);
      }),
    );
  };

  const next = pairs.findIndex((pair) => !votes[pair.id]);
  if (next === 0) {
    show(
      el('h1', { textContent: 'Which text is better on the mirror?' }),
      el('p', { textContent: `You see ${pairs.length} cards, each written in two ways. One is from the software, one from a language model. Which one is which comes at the end. Every event is invented.` }),
      el('p', { textContent: 'Imagine you walk past the mirror and have two seconds. If both are equally good, press "Same". You can stop at any time.' }),
      el('div', { className: 'votes' }, el('button', { type: 'button', className: 'same', textContent: 'Start', onclick: () => ask(0) })),
    );
  } else {
    ask(next < 0 ? pairs.length : next);
  }
};

//   data  { id, model, pairs, neededPairs, neededShare }
const pageOf = (data) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Which text is better on the mirror?</title>
<style>${STYLE}</style>
</head>
<body>
<main></main>
<script>
(${page})(${JSON.stringify(data).replace(/</g, '\\u003c')});
</script>
</body>
</html>
`;

module.exports = { pageOf };
