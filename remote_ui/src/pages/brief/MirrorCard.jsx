/* eslint-disable react/jsx-no-literals -- words from before the new admin */
// The card as the display draws it: the time on the left, what it is about and what to do on the right, the note below.
//   below  (line) -> what this page puts under a line
export const MirrorCard = ({ card: { lines, note }, accent, isSmall = false, below }) => {
  const [large, normal] = isSmall ? ['text-[15px]', 'text-[13px]'] : ['text-lg sm:text-xl', 'text-sm sm:text-base'];
  return (
    <div className={`rounded-2xl border border-slate-800 bg-black ${isSmall ? 'px-3 py-3' : 'px-3 py-5 sm:px-6'}`}>
      {lines.length === 0 && !note && <p className={`${normal} text-slate-400`}>The card is empty.</p>}
      <ul className={isSmall ? 'space-y-3' : 'space-y-5'}>
        {lines.map((line) => {
          const isUrgent = line.tone === 'act';
          return (
            <li key={line.key} className={`grid ${isSmall ? 'grid-cols-[64px,minmax(0,1fr)] gap-x-3' : 'grid-cols-[72px,minmax(0,1fr)] gap-x-3 sm:grid-cols-[110px,minmax(0,1fr)] sm:gap-x-5'}`}>
              <div className="text-right text-slate-300" style={isUrgent ? { color: accent } : undefined}>
                {line.when.day && <div className={normal}>{line.when.day}</div>}
                <div className={`${large} tabular-nums`}>{line.when.time}</div>
              </div>
              <div>
                <div className={`${large} font-medium text-white`}>{line.main}</div>
                {line.detail.length > 0 && (
                  <div className={`${normal} text-slate-300`} style={isUrgent ? { color: accent } : undefined}>
                    {line.detail.join(' · ').replaceAll('? · ', '? ')}
                  </div>
                )}
              </div>
              {below && <div className="col-start-2 mt-1">{below(line)}</div>}
            </li>
          );
        })}
      </ul>
      {note && (
        <p className={`${normal} text-slate-400 ${lines.length ? 'mt-4' : ''} ${isSmall ? 'pl-[76px]' : 'pl-[84px] sm:pl-[130px]'}`}>{note}</p>
      )}
    </div>
  );
};
