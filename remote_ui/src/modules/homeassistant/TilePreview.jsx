import { useSettings } from '../../settings/index.js';
import { QUIET_COLORS } from './tileColors.js';
import { NO_VALUE_ICON, TILE_ICONS } from './tileIcons.js';
import { contentOf, fittingSize, nameOf } from './tiles.js';

const ICON_IDS = Object.keys(TILE_ICONS);

export const TileIcon = ({ path, size, color }) => (
  <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} fill={color ?? 'currentColor'} className="shrink-0"><path d={path} /></svg>
);

const Badge = ({ path, size, colors }) => (
  <span className="flex shrink-0 items-center justify-center rounded-full" style={{ width: size, height: size, background: colors.badge }}>
    <TileIcon path={path} size={size / 2} color={colors.accent} />
  </span>
);

const Name = ({ text, size, room, rows = 2, align, color }) => {
  const parts = rows === 1 ? [text] : text.split(/[\s-]+/);
  const letters = Math.max(...parts.map((part) => part.length));
  return (
    <span
      className={`w-full ${rows === 1 ? 'truncate' : 'line-clamp-2 [overflow-wrap:anywhere]'}`}
      style={{ color, fontSize: fittingSize(letters, { size, room, atLeast: size * 0.7 }), fontWeight: 500, textAlign: align }}
    >
      {text}
    </span>
  );
};

const Value = ({ text, size, room, atLeast = 0.4, color }) => (
  <span className="max-w-full truncate" style={{ color, fontSize: fittingSize(text.length, { size, room, atLeast: size * atLeast }), fontWeight: 700 }}>{text}</span>
);

const Reason = ({ text, size, color }) => <span className="line-clamp-2" style={{ color, fontSize: size }}>{text}</span>;

// As _small, _medium and _large in display_app/lib/widgets/modules/ha_tile.dart, with a side of 68.
const Small = ({ name, content, colors, path }) => {
  const isValue = content?.tone === 'value';
  return (
    <>
      <TileIcon path={path} size={isValue ? 18 : 22} color={colors.accent} />
      {isValue && <Value text={content.value} size={14} room={54} color={colors.ink} />}
      <Name text={name} size={10} room={54} rows={isValue ? 1 : 2} align="center" color={colors.ink} />
      {content && !isValue && (
        <span className="absolute right-[6px] top-[6px] h-[8px] w-[8px] rounded-full" style={{ border: `1.5px solid ${colors.accent}`, background: content.tone === 'on' ? colors.accent : undefined }} />
      )}
    </>
  );
};

const Medium = ({ name, content, colors, path, missing }) => (
  <>
    <Badge path={path} size={34} colors={colors} />
    <span className="flex min-w-0 flex-1 flex-col items-start">
      <Name text={name} size={12} room={88} rows={content ? 2 : 1} color={colors.ink} />
      {!content && <Reason text={missing} size={9.5} color={colors.accent} />}
      {content?.tone === 'value' && <Value text={content.value} size={17} room={88} color={colors.ink} />}
      {content && content.tone !== 'value' && <Value text={content.value} size={12} room={88} atLeast={0.6} color={colors.accent} />}
    </span>
  </>
);

const Large = ({ name, content, colors, path, missing }) => (
  <>
    <Badge path={path} size={40} colors={colors} />
    <span className="flex-1" />
    {content?.tone === 'value' && <Value text={content.value} size={32} room={118} color={colors.ink} />}
    {content && content.tone !== 'value' && <Value text={content.value} size={20} room={118} atLeast={0.6} color={colors.accent} />}
    <Name text={name} size={15} room={118} color={colors.ink} />
    {!content && <Reason text={missing} size={11} color={colors.accent} />}
  </>
);

const SHAPES = {
  small: { Content: Small, box: 'h-[68px] w-[68px] flex-col items-center justify-between rounded-[16px] p-[6px]' },
  medium: { Content: Medium, box: 'h-[68px] w-[148px] items-center gap-[8px] rounded-[16px] p-[8px]' },
  large: { Content: Large, box: 'h-[148px] w-[148px] flex-col items-start rounded-[22px] p-[14px]' },
};

// One tile as it hangs on the wall, only smaller. It is a picture: larger text in the browser does not change it, and a long
// name is cut where the mirror cuts it.
//   thing    what Home Assistant says about it, or nothing
//   origin   its name in Home Assistant, when it is known
//   missing  why there is no value
//   isBesideName  its name and why it has no value stand beside it, so a screen reader only hears the value
export const TilePreview = ({ tile, thing, origin, missing, isBesideName = false }) => {
  const content = contentOf(tile, thing, ICON_IDS, useSettings().draft.system.displayLocale);
  const colors = content?.colors ?? QUIET_COLORS;
  const { Content, box } = SHAPES[tile.displayType] ?? SHAPES.medium;
  const name = nameOf(tile, origin);
  return (
    <span
      role="img"
      {...(isBesideName && !content ? { 'aria-hidden': true } : { 'aria-label': isBesideName ? content.value : [name, content?.value ?? missing].join(', ') })}
      data-may-cut
      className={`relative flex shrink-0 overflow-hidden ${box}`}
      style={{ background: `linear-gradient(to bottom right, ${colors.top}, ${colors.bottom})`, border: `1px solid ${colors.border}`, fontFamily: 'var(--mirror-font), Manrope, sans-serif', lineHeight: 1.15 }}
    >
      <Content name={name} content={content} colors={colors} path={content ? TILE_ICONS[content.icon] : NO_VALUE_ICON} missing={missing} />
    </span>
  );
};
