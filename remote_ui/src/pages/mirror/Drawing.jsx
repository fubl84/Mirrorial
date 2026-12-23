import { iconOf } from '../../modules/index.js';
import { GRID } from './layout.js';

// The mirror as a small drawing: where the parts of one side stand.
//   typeOf  (id) -> the type of a part
//   marked  ids of the parts that stand out
export const Drawing = ({ places, side, typeOf, marked = [], className = 'w-full' }) => {
  const [across, down] = [100 / GRID[side].columns, 100 / GRID[side].rows];
  return (
    <span aria-hidden className={`relative isolate block rounded-md bg-black ${side === 'portrait' ? 'aspect-[9/16]' : 'aspect-[16/9]'} ${className}`}>
      {places.map(({ id, x, y, w, h }) => {
        const Icon = iconOf(typeOf(id));
        const isMarked = marked.includes(id);
        return (
          <span key={id} className={`absolute p-px ${isMarked ? 'z-10' : ''}`} style={{ left: `${x * across}%`, top: `${y * down}%`, width: `${w * across}%`, height: `${h * down}%` }}>
            <span className={`grid h-full place-items-center overflow-hidden rounded-[3px] ${isMarked ? 'bg-onpink text-pink shadow-[inset_0_0_0_1px_theme(colors.pink)]' : 'bg-raised text-soft'}`}><Icon size={13} /></span>
          </span>
        );
      })}
    </span>
  );
};
