import { useState } from 'react';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';

const SHOWN = 3;

// The list of changes is written for README and page, so it can have **bold**, *leaning* and `code` in it.
const MARKS = /\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`/;
const plain = (text) => text.split(MARKS).map((part, index) => (index % 4 === 1 ? <b key={index} className="text-ink">{part}</b> : part));

// What is new, in the words of the list of changes. A version that nobody has translated comes in the other language.
//   news  [{ version, date, de: [{ title, text }], en }], the newest first
export const News = ({ news }) => {
  const { system: { updates: texts }, format } = useTexts();
  const [isAll, setIsAll] = useState(false);
  const other = format.language === 'de' ? 'en' : 'de';
  const all = news.flatMap((version) => {
    const language = version[format.language]?.length ? format.language : other;
    return (version[language] ?? []).map(({ title, text }, index) => ({ key: `${version.version} ${index}`, title, text, language, of: index === 0 ? version : null }));
  });
  const shown = isAll ? all : all.slice(0, SHOWN);
  return (
    <div>
      {shown.map(({ key, title, text, language, of }) => (
        <div key={key} className="mt-3 first:mt-0">
          {of && news.length > 1 && <h4 className="mb-1 mt-5 text-small font-semibold text-soft">{texts.ofVersion(of.version, format.day(of.date))}</h4>}
          <div lang={language}>
            <p className="font-semibold leading-snug">{title.replace(/\.$/, '')}</p>
            <p className="text-small text-soft">{plain(text)}</p>
          </div>
        </div>
      ))}
      {all.length > SHOWN && <Button kind="quiet" className="-ml-4 mt-1 !text-pink" aria-expanded={isAll} onClick={() => setIsAll(!isAll)}>{isAll ? texts.fewerNews : texts.allNews}</Button>}
    </div>
  );
};
