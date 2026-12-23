// The colours of the page. Pink means "you are here" or "this is the main button", amber "not saved" or "needs a look", and
// green "works" or "saved". None of them ever says it alone, there are always words with it.
export const COLORS = {
  page: '#05070f',
  side: '#080b16',
  card: '#0e1322',
  raised: '#151b2d',
  input: '#080c18',
  sheet: '#121829',
  bar: '#1b1a22',
  line: '#222a40', // between things, it is no control
  control: '#5b6784', // around a field or a button
  ink: '#f3f5fa',
  soft: '#aeb8cc',
  pink: '#ff8bbf',
  onpink: '#2a0716',
  amber: '#fbc566',
  onamber: '#241700',
  green: '#7be3b1',
  red: '#ff9b9b',
};

const BACKGROUNDS = ['page', 'side', 'card', 'raised', 'input', 'sheet', 'bar'];
// [in front, behind, the least contrast]. Text needs 4.5, the border of a control 3 (WCAG 2.2, 1.4.3 and 1.4.11).
export const PAIRS = [
  ...['ink', 'soft', 'pink', 'amber', 'green', 'red'].flatMap((color) => BACKGROUNDS.map((behind) => [color, behind, 4.5])),
  ['onpink', 'pink', 4.5],
  ['onamber', 'amber', 4.5],
  ...['card', 'input', 'sheet', 'page'].map((behind) => ['control', behind, 3]),
];
