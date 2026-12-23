import { useTexts } from '../../texts/index.js';
import { useBrief } from './useBrief.js';
import './roboto.css';

// The card as the mirror draws it (display_app/lib/widgets/modules/daily_brief_module.dart): the time on the left, what it is
// about on the right, and the note below. Its words are in the language of the mirror.
export const MirrorCard = ({ card: { lines, note }, isSmall = false }) => {
  const { brief: t } = useTexts();
  const { family: { theme: { primaryColor, accentColor, fontFamily }, locale } } = useBrief();
  const shade = (percent) => ({ color: `color-mix(in srgb, ${primaryColor} ${percent}%, black)` });
  const [large, small, columns] = isSmall
    ? ['text-label', 'text-tiny', 'grid-cols-[4.25rem_minmax(0,1fr)] gap-x-3']
    : ['text-[1.3rem] leading-snug', 'text-[0.95rem]', 'grid-cols-[4.75rem_minmax(0,1fr)] gap-x-3 md:grid-cols-[5rem_minmax(0,1fr)] md:gap-x-4'];
  return (
    <div style={{ color: primaryColor, fontFamily: `"${fontFamily}", Roboto, sans-serif` }} className={`rounded-control border border-line bg-black font-normal ${isSmall ? 'grid grid-cols-1 gap-2.5 p-3' : 'grid grid-cols-1 gap-5 px-3 py-5 md:pr-6'}`}>
      {lines.length === 0 && !note && <p className={small} style={shade(70)}>{t.card.empty}</p>}
      {lines.length > 0 && (
        <ul lang={locale} className={`grid grid-cols-1 ${isSmall ? 'gap-2.5' : 'gap-5'}`}>
          {lines.map(({ key, tone, when, main, detail }) => {
            const urgent = tone === 'act' ? { color: accentColor } : undefined;
            return (
              <li key={key} className={`grid ${columns}`}>
                <div className="text-right" style={urgent ?? shade(70)}>
                  {when.day && <div className={small}>{when.day}</div>}
                  <div className={`${large} tabular-nums`}>{when.time}</div>
                </div>
                <div>
                  <div className={`${large} font-bold`}>{main}</div>
                  {detail.length > 0 && <div className={small} style={urgent ?? shade(80)}>{detail.join(' · ').replaceAll('? · ', '? ')}</div>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {note && <div className={`grid ${columns}`}><p lang={locale} style={shade(55)} className={`col-start-2 ${small}`}>{note}</p></div>}
    </div>
  );
};
