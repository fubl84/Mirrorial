import { useMemo } from 'react';
import { useSetting } from '../../settings/index.js';
import { LANGUAGES, setLanguage, useLanguage, useTexts } from '../../texts/index.js';
import { Card } from '../../ui/Card.jsx';
import { ChoiceField, SelectField } from '../../ui/fields.jsx';
import { LineField, Lines } from './Line.jsx';

// Towns. Some browsers also list "Factory", "CST6CDT" and "Etc/GMT+5", where nobody lives.
const isPlace = (zone) => /^(?!Etc\/|SystemV\/).+\//.test(zone) || zone === 'UTC';
const townOf = (zone = '') => zone.split('/').at(-1).replaceAll('_', ' ');

//   zoneOfDevice  the one that counts while nobody has chosen another
const TimeZone = ({ zoneOfDevice }) => {
  const { system: { time: texts } } = useTexts();
  const { value } = useSetting('/system/timezone');
  const options = useMemo(() => {
    const zones = Intl.supportedValuesOf('timeZone').filter(isPlace).map((zone) => [zone, townOf(zone)]).sort(([, one], [, other]) => one.localeCompare(other));
    return [['', texts.automatic(townOf(zoneOfDevice))], ...zones];
  }, [texts, zoneOfDevice]);
  const isKnown = options.some(([zone]) => zone === value);
  return <SelectField path="/system/timezone" options={isKnown ? options : [...options, [value, townOf(value)]]} />;
};

export const LanguageAndTime = ({ device }) => {
  const { system: { time: texts } } = useTexts();
  const language = useLanguage();
  const ofPage = <>{texts.ofPage}<span className="block text-small font-normal text-soft">{texts.onlyHere}</span></>;
  return (
    <Card title={texts.title}>
      <Lines>
        <LineField><SelectField path="/system/displayLocale" /></LineField>
        <LineField><SelectField label={ofPage} value={language} onChange={setLanguage} options={LANGUAGES} /></LineField>
        <LineField><ChoiceField path="/system/timeFormat" /></LineField>
        <LineField><TimeZone zoneOfDevice={device?.timeZone} /></LineField>
      </Lines>
    </Card>
  );
};
