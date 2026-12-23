import { LayoutTemplate, Minus, Palette, Plus, Rows3, Trash2 } from 'lucide-react';
import { contrastBetween, isColor } from '../../modules/homeassistant/tileColors.js';
import { MODULES } from '../../modules/index.js';
import { useSetting } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { Button, IconButton } from '../../ui/Button.jsx';
import { IconTile } from '../../ui/Lead.jsx';
import { ChoiceField, ColorField, NumberField, SelectField } from '../../ui/fields.jsx';
import { isSame } from '../../settings/merge.js';
import { SidePanel } from './SidePanel.jsx';
import { steps } from './actions.js';
import { iconOf } from './partIcon.js';
import { setUpBefore } from './parts.js';
import { READY_MADE } from './readyMade.js';

// What stands beside the picture when no part is chosen.

// As the display writes when nobody has chosen anything (display_app/lib/main.dart).
const COLORS = { primaryColor: '#FFFFFF', secondaryColor: '#888888', accentColor: '#00BCD4' };
const TEXT = { min: 8, max: 64 };
const READABLE = 4.5; // contrast of a text with what is behind it (WCAG 2.2, 1.4.3)
const isHardToRead = (color) => isColor(color) && contrastBetween(color, '#000000') < READABLE;

const MirrorColor = ({ name, texts }) => {
  const path = `/theme/${name}`;
  const { value = '', set } = useSetting(path);
  const standard = COLORS[name];
  return <ColorField path={path} help={isHardToRead(value) ? texts.hardToRead : undefined} standard="" value={value.toUpperCase() === standard ? '' : value} onChange={(color) => set(color || standard)} />;
};

export const LookPanel = ({ now }) => {
  const { texts } = now;
  const { value: size, set } = useSetting('/theme/fontSizeBase');
  return (
    <SidePanel now={now} icon={Palette} title={texts.look}>
      <div className="grid gap-2">
        <NumberField path="/theme/fontSizeBase" {...TEXT} />
        <div className="flex flex-wrap gap-2">
          <Button icon={Minus} isWaiting={!(size > TEXT.min)} onClick={() => set(size - 1)}>{texts.textSmaller}</Button>
          <Button icon={Plus} isWaiting={!(size < TEXT.max)} onClick={() => set(size + 1)}>{texts.textLarger}</Button>
        </div>
      </div>
      <SelectField path="/theme/fontFamily" />
      {Object.keys(COLORS).map((name) => <MirrorColor key={name} {...{ name, texts }} />)}
    </SidePanel>
  );
};

const Offer = ({ type, title, sub, onClick, children }) => (
  <li className="flex items-center gap-2 py-1.5">
    <button type="button" onClick={onClick} className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3.5 rounded-control text-left hover:bg-raised">
      <IconTile icon={iconOf(type)} />
      <span className="min-w-0">
        <span className="block font-semibold leading-snug">{title}</span>
        <span className="block text-small text-soft">{sub}</span>
      </span>
    </button>
    {children}
  </li>
);
const Heading = ({ children }) => <h3 className="text-small font-semibold text-soft">{children}</h3>;

export const AddPanel = ({ now, actions }) => {
  const { tree, moduleTypes, side, texts, typeName } = now;
  const all = useTexts();
  const known = setUpBefore(tree, side);
  // Two parts of the same kind differ in what is set there: "Bremen".
  const about = ({ id, type, isElsewhere }) => [MODULES[type]?.summary?.(tree.modules[id].config, all), isElsewhere ? texts.add.elsewhere[side] : texts.add.nowhere].filter(Boolean).join('. ');
  return (
    <SidePanel now={now} icon={Plus} title={texts.addPart}>
      {known.length > 0 && (
        <div>
          <Heading>{texts.add.before}</Heading>
          <ul className="divide-y divide-line">
            {known.map(({ id, type, isElsewhere }) => (
              <Offer key={id} type={type} title={typeName(type)} sub={about({ id, type, isElsewhere })} onClick={() => actions.addAgain(id)}>
                {!isElsewhere && <IconButton icon={Trash2} label={texts.add.throwAway(typeName(type))} onClick={() => actions.throwAway(id)} />}
              </Offer>
            ))}
          </ul>
          <div className="h-3" />
          <Heading>{texts.add.new}</Heading>
        </div>
      )}
      <ul className={`divide-y divide-line ${known.length ? '-mt-4' : ''}`}>
        {Object.keys(moduleTypes).map((type) => <Offer key={type} type={type} title={typeName(type)} sub={texts.add.about[type]} onClick={() => actions.add(type)} />)}
      </ul>
    </SidePanel>
  );
};

// The mirror as a small drawing.
const Drawing = ({ places, now }) => {
  const { grid, side, typeOf } = now;
  const [across, down] = [100 / grid.columns, 100 / grid.rows];
  return (
    <span aria-hidden className={`relative block w-full rounded-md bg-black ${side === 'portrait' ? 'aspect-[9/16]' : 'aspect-[16/9]'}`}>
      {places.map(({ id, x, y, w, h }) => {
        const Icon = iconOf(typeOf(id));
        return (
          <span key={id} className="absolute p-px" style={{ left: `${x * across}%`, top: `${y * down}%`, width: `${w * across}%`, height: `${h * down}%` }}>
            <span className="grid h-full place-items-center overflow-hidden rounded-[3px] bg-raised text-soft"><Icon size={13} /></span>
          </span>
        );
      })}
    </span>
  );
};

export const ReadyMadePanel = ({ now, actions }) => {
  const { places, texts: { readyMade }, side } = now;
  return (
    <SidePanel now={now} icon={LayoutTemplate} title={readyMade.title}>
      <p className="text-small text-soft">{readyMade.help}</p>
      <div className={`grid gap-3 ${side === 'portrait' ? 'grid-cols-[repeat(auto-fill,minmax(min(100%,8.2rem),1fr))]' : 'grid-cols-1'}`}>
        {READY_MADE.map((name) => {
          const next = actions.arranged(name);
          return (
            <button key={name} type="button" aria-pressed={isSame(next, places)} onClick={() => actions.arrange(name)} className="grid content-start gap-2 rounded-control border border-control p-2 text-left text-label font-semibold hover:bg-raised aria-pressed:border-pink aria-pressed:bg-pink/10">
              <Drawing places={next} now={now} />
              {readyMade.names[name]}
            </button>
          );
        })}
      </div>
    </SidePanel>
  );
};

export const GapPanel = ({ now }) => {
  const { side, gap, texts } = now;
  const path = `/layouts/${side}/gap`;
  const { set } = useSetting(path);
  // In points of the mirror. Another one from before stays and is offered too.
  const sizes = Object.entries({ [gap]: texts.gapNow(gap), ...texts.choices.gap });
  const choose = (next) => {
    steps.begin();
    set(next);
  };
  return (
    <SidePanel now={now} icon={Rows3} title={texts.settings.gap}>
      <ChoiceField path={path} value={gap} onChange={choose} asButtons options={sizes} />
    </SidePanel>
  );
};
