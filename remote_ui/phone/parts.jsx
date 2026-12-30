import { useEffect, useRef } from 'react';
import { Avatar } from '../src/ui/Lead.jsx';
import { BUTTON_CLASS } from '../src/ui/styles.js';
import { texts } from './texts.js';

// The parts of the page for the phone that have the look of the settings page and not its settings.

const MAIN_CLASS = 'inline-flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-card bg-main px-4 py-2 font-bold text-onmain transition aria-disabled:opacity-60';
export const Button = ({ kind, icon: Icon, isWaiting, onClick, className = '', children, ...rest }) => (
  <button type="button" {...rest} aria-disabled={isWaiting || undefined} onClick={isWaiting ? undefined : onClick} className={`${kind === 'main' ? MAIN_CLASS : `${BUTTON_CLASS} w-full`} ${className}`}>
    {Icon && <Icon size={19} aria-hidden className="shrink-0" />}
    {children}
  </button>
);

// Who writes. Before the phone is known there is nobody to name.
export const Head = ({ phone, sub }) => (
  <header className="flex items-center gap-3">
    {phone && <Avatar name={phone.name} color={phone.color} />}
    <div className="min-w-0">
      <p className="text-title font-extrabold leading-tight">{phone?.name ?? 'Mirrorial'}</p>
      <p className="text-label text-soft">{sub ?? texts.to}</p>
    </div>
  </header>
);

const TONES = { green: 'text-green', amber: 'text-amber', plain: 'text-pink' };
// What is going on now. It takes the focus when it comes, so that a screen reader begins there.
export const State = ({ icon: Icon, tone = 'plain', title, children }) => {
  const heading = useRef(null);
  useEffect(() => { heading.current.focus({ preventScroll: true }); }, []);
  return (
    <section className="grid grid-cols-[26px_1fr] gap-x-3">
      <Icon size={26} aria-hidden className={TONES[tone]} />
      <h1 ref={heading} tabIndex={-1} className="text-heading font-bold leading-snug">{title}</h1>
      <div className="col-start-2 mt-1 grid gap-2 text-soft">{children}</div>
    </section>
  );
};

export const Problem = ({ icon: Icon, title, children }) => (
  <div role="alert" className="flex gap-3 rounded-card border border-amber/50 bg-amber/10 px-4 py-3 text-label">
    <Icon size={22} aria-hidden className="mt-px shrink-0 text-amber" />
    <div><p className="font-bold">{title}</p><p className="text-soft">{children}</p></div>
  </div>
);

//   options  [[value, words]]
export const Choice = ({ label, name, value, onChange, options, help }) => (
  <fieldset className="min-w-0">
    <legend className="mb-2 font-bold">{label}</legend>
    <div className="grid grid-cols-[repeat(auto-fit,minmax(4.9rem,1fr))] gap-2">
      {options.map(([each, words]) => (
        <label key={each} className="relative">
          <input type="radio" name={name} value={each} checked={each === value} onChange={() => onChange(each)} className="peer absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-control" />
          <span className="pointer-events-none grid min-h-[46px] place-items-center rounded-control border border-control bg-card px-1.5 py-1 text-center text-label font-semibold leading-tight text-soft peer-checked:border-pink peer-checked:bg-pink/10 peer-checked:text-ink peer-checked:shadow-[inset_0_0_0_1px_rgb(var(--pink))]">{words}</span>
        </label>
      ))}
    </div>
    {help && <p className="mt-2 text-label text-soft">{help}</p>}
  </fieldset>
);

export const Switch = ({ label, help, value, onChange }) => (
  <button type="button" role="switch" aria-checked={value} aria-label={label} aria-describedby="switch-help" onClick={() => onChange(!value)} className="flex w-full items-center gap-4 rounded-control text-left">
    <span className="min-w-0 flex-1"><span className="block font-bold">{label}</span><span id="switch-help" className="block text-label text-soft">{help}</span></span>
    <span aria-hidden className={`relative h-[31px] w-[52px] shrink-0 rounded-full border transition ${value ? 'border-main bg-main' : 'border-control bg-raised'}`}>
      <span className={`absolute top-[3px] h-[23px] w-[23px] rounded-full transition-all ${value ? 'left-[25px] bg-onmain' : 'left-[3px] bg-control'}`} />
    </span>
  </button>
);
