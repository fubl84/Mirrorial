export const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-[#ff8bbf]';

export const FIELD_CLASS = 'w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-[#ff8bbf] transition-all text-sm';
export const LABEL_CLASS = 'block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2';
export const HELP_CLASS = 'mt-2 text-xs text-slate-400';
export const BUTTON_CLASS = `min-h-[44px] rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50 ${FOCUS}`;
export const QUIET_BUTTON_CLASS = `min-h-[44px] rounded-xl px-3 py-2 text-sm font-semibold text-slate-300 underline decoration-slate-600 underline-offset-4 transition hover:text-white disabled:opacity-50 ${FOCUS}`;
export const PRIMARY_BUTTON_CLASS = `min-h-[44px] rounded-xl bg-gradient-to-r from-[#ff86d3] via-[#ff8ea8] to-[#ffb28f] px-5 py-2 text-sm font-semibold text-slate-950 transition hover:brightness-105 disabled:opacity-60 ${FOCUS}`;
export const chipClass = (isOn) => `min-h-[44px] rounded-full border px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${FOCUS} ${
  isOn ? 'border-[#ff8bbf] bg-[#ff8bbf]/20 text-white' : 'border-slate-700 bg-slate-800 text-slate-200 hover:border-slate-500 hover:text-white'}`;
export const ICON_BUTTON_CLASS = `flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-40 ${FOCUS}`;
