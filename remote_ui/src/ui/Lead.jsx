import { colorOf } from '../../../backend/src/settings/people.mjs';

// What stands in front of a row.

//   color  of the thing itself, in the place of a tone
export const IconTile = ({ icon: Icon, tone = 'text-soft', color }) => (
  <span aria-hidden style={{ color }} className={`grid h-[42px] w-[42px] shrink-0 place-items-center rounded-control bg-raised ${tone}`}><Icon size={21} /></span>
);

// A person as a coloured letter.
//   place  in the household, for the colour
//   color  of somebody who may have moved out
export const Avatar = ({ name = '', place = 0, color = colorOf(place), isSmall = false }) => (
  <span aria-hidden style={{ background: color }} className={`grid shrink-0 place-items-center rounded-full font-extrabold text-[#0b0e18] ${isSmall ? 'h-7 w-7 text-tiny' : 'h-[42px] w-[42px] text-title'}`}>
    {[...name.trim()][0]?.toUpperCase() ?? '?'}
  </span>
);

export const Dot = ({ color }) => <span aria-hidden style={{ background: color || '#94a3b8' }} className="h-[18px] w-[18px] shrink-0 rounded-full shadow-[inset_0_0_0_2px_rgba(255,255,255,0.25)]" />;
