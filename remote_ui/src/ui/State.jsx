const DOTS = { works: 'bg-green', problem: 'bg-amber', off: 'border-2 border-control' };

// How something is, as a dot with words.
//   is  'works', 'problem' or 'off'
export const State = ({ is, children }) => (
  <span className={`inline-flex items-center gap-2 text-small font-semibold ${is === 'problem' ? 'text-amber' : 'text-soft'}`}>
    <span aria-hidden className={`h-[9px] w-[9px] shrink-0 rounded-full ${DOTS[is]}`} />
    {children}
  </span>
);
