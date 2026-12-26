import { createLucideIcon } from 'lucide-react';

// A bin on wheels, as it stands on the mirror. The trash can of lucide-react means "Remove" on every page.
export const BinIcon = createLucideIcon('BinOnWheels', [
  ['path', { d: 'M3 6h18', key: 'lid' }],
  ['path', { d: 'M5 6l1.2 13.2A2 2 0 0 0 8.2 21H13', key: 'body' }],
  ['path', { d: 'M18.6 6l-.8 8', key: 'back' }],
  ['circle', { cx: 17, cy: 18.5, r: 2.5, key: 'wheel' }],
]);
