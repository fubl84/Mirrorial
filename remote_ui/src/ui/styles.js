// The look of what can be pressed and filled in. Pages take the parts of ui/ and not these.

const PRESSED = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-control px-4 py-2 text-label font-semibold leading-tight transition disabled:opacity-40 aria-disabled:opacity-40';

export const BUTTON_CLASS = `${PRESSED} border border-control text-ink hover:bg-raised`;
export const PRIMARY_BUTTON_CLASS = `${PRESSED} border border-pink bg-pink text-onpink hover:brightness-110`;
export const QUIET_BUTTON_CLASS = `${PRESSED} border border-transparent text-soft hover:bg-raised hover:text-ink`;
export const DANGER_BUTTON_CLASS = `${PRESSED} border border-red/50 text-red hover:bg-red/10`;
export const ICON_BUTTON_CLASS = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-soft transition hover:bg-raised hover:text-ink disabled:opacity-40';

// An iPhone zooms into a field with a smaller text than 1rem.
export const fieldClass = ({ isChanged, isWrong } = {}) => `block min-h-[46px] w-full rounded-xl border bg-input px-3.5 py-2 text-ink max-md:text-[1rem] ${(isWrong && 'border-red') || (isChanged ? 'border-amber' : 'border-control')}`;
export const FIELD_CLASS = fieldClass();
export const LABEL_CLASS = 'block text-label font-semibold text-ink';
export const HELP_CLASS = 'mt-1.5 text-small text-soft';

const CHIP = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border text-label font-semibold leading-tight transition';
const CHOSEN = 'border-pink bg-pink/10 text-ink';
const NOT_CHOSEN = 'border-control text-soft hover:text-ink';
//   isRound  for an icon or a colour alone
export const chipClass = (isOn, isRound = false) => `${CHIP} ${isRound ? 'w-11' : 'min-w-[44px] px-4 py-1.5'} ${isOn ? CHOSEN : NOT_CHOSEN}`;
