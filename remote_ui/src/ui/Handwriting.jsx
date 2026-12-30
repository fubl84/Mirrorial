import { SIGNS } from '../../../backend/src/notes/text.mjs';

const SIGN = new RegExp(`([${SIGNS.join('')}])`, 'u');

// The handwriting of the mirror, with the same two fonts. The five signs have the colour of the person.
//   color  '' for a note without a name
export const Handwriting = ({ text, color, className = '' }) => (
  <span className={`font-hand [overflow-wrap:anywhere] ${className}`}>
    {text.split(SIGN).map((part, index) => (index % 2 ? <span key={index} style={{ color: color || '#d4d4d8' }}>{part}</span> : part))}
  </span>
);
