import { Fragment } from 'react';
import { iconOf } from '../../modules/icons.js';
import { MODULES } from '../../modules/index.js';
import { useTexts } from '../../texts/index.js';
import { RemovedRow } from '../../ui/List.jsx';
import { choose } from './actions.js';
import { pagesOf, partFor, rowsAt } from './parts.js';

// Everything that hangs on the mirror, from top to bottom. A part that takes turns has its pages below it.

// Two parts of the same kind differ in what is set there: "Bremen".
const About = ({ id, now: { tree, side, typeOf } }) => {
  const texts = useTexts();
  const about = (each) => MODULES[typeOf(each)]?.summary?.(tree.modules[each].config, texts);
  const isAlike = (each) => typeOf(each) !== typeOf(id) || !partFor(tree, side, each) || about(each) === about(id);
  if (Object.keys(tree.modules).every(isAlike)) return null;
  return <span data-may-cut className="line-clamp-2 text-small font-normal text-soft">{about(id)}</span>; // all of it stands in its settings
};

const Part = ({ id, now, isInside = false }) => {
  const { tree, chosen, nameOf, typeOf } = now;
  const Icon = iconOf(typeOf(id));
  const isChosen = chosen === id;
  return (
    <li className={isInside ? 'pl-5' : ''}>
      <button
        type="button"
        data-row={id}
        aria-pressed={isChosen}
        onClick={() => choose(tree, id)}
        className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-control border px-2.5 py-1 text-left font-semibold leading-tight transition md:min-h-[46px] ${isChosen ? 'border-pink bg-pink/10 text-ink' : 'border-transparent text-soft hover:text-ink'}`}
      >
        <Icon size={20} aria-hidden className="shrink-0" />
        <span className="min-w-0 hyphens-auto">{nameOf(id)}<About {...{ id, now }} /></span>
      </button>
    </li>
  );
};

export const PartList = ({ now, actions }) => {
  const { tree, saved, side, texts, nameOf } = now;
  return (
    <section data-parts aria-labelledby="mirror-parts" className="min-w-0">
      <h2 id="mirror-parts" tabIndex={-1} className="px-2.5 pb-2 text-[1rem] font-bold leading-snug">{texts.onMirror}</h2>
      <ul className="grid grid-cols-1">
        {rowsAt(saved, tree, side).map(({ id, isRemoved }) => (isRemoved
          ? (
            // The row of ui/List.jsx is for the whole width of a card.
            <li key={id} data-removed={id} className="px-2.5 [&>div>p]:basis-full [&>div]:flex-wrap [&>div]:gap-2">
              <RemovedRow name={nameOf(id)} onKeep={() => actions.keep(id)} />
            </li>
          )
          : (
            <Fragment key={id}>
              <Part {...{ id, now }} />
              {pagesOf(tree, id).filter((page) => tree.modules[page.id]).map((page) => <Part key={page.id} id={page.id} now={now} isInside />)}
            </Fragment>
          )))}
      </ul>
    </section>
  );
};
