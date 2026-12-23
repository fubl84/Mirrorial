import { typeAt } from '../settings/changes.js';
import { homeOf } from '../settings/homes.js';
import { settings, useSettings } from '../settings/index.js';
import { isObject } from '../settings/paths.js';
import { changeText } from '../settings/words.js';
import { useTexts } from '../texts/index.js';
import { Button } from '../ui/Button.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { useNames } from './useNames.js';

// A stored value in words.
const valueText = (value, { page, label }, texts) => {
  const { nothing, on, off } = texts.shell.both;
  const choice = texts[page]?.choices?.[label]?.[value];
  if (choice) return choice;
  if (typeof value === 'boolean') return value ? on : off;
  if (Array.isArray(value)) return texts.format.list(value.map((each) => (isObject(each) ? each.name || each.label || each.entityId || each.id : String(each)))) || nothing;
  if (isObject(value)) return value.label ?? nothing;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return texts.format.day(value);
  return String(value ?? '') || nothing;
};

const Choice = ({ title, text, button, onChoose, isFirst }) => (
  <div className="flex items-center gap-3 rounded-control border border-line bg-card py-2.5 pl-4 pr-2.5">
    <p className="min-w-0 flex-1"><span className="block text-small text-soft">{title}</span><span className="block font-semibold">{text}</span></p>
    <Button autoFocus={isFirst} onClick={onChoose}>{button}</Button>
  </div>
);

const Question = ({ home, mine, theirs, name, isFirst }) => {
  const texts = useTexts();
  const { both } = texts.shell;
  const decide = (whose) => () => settings.decide(home.key, whose);
  // One side removed what the other one changed.
  if (mine === undefined || theirs === undefined) {
    const isGoneHere = mine === undefined;
    return (
      <div className="grid gap-3">
        <p className="font-semibold">{(isGoneHere ? both.goneHere : both.goneThere)(name)}</p>
        <div className="flex flex-wrap gap-3">
          <Button autoFocus={isFirst} onClick={decide(isGoneHere ? 'theirs' : 'mine')}>{isGoneHere ? both.keep : both.bringBack}</Button>
          <Button onClick={decide(isGoneHere ? 'mine' : 'theirs')}>{both.remove}</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      <p className="font-semibold">{name}</p>
      <Choice title={both.yours} text={valueText(mine, home, texts)} button={both.keepYours} onChoose={decide('mine')} isFirst={isFirst} />
      <Choice title={both.other} text={valueText(theirs, home, texts)} button={both.takeOther} onChoose={decide('theirs')} />
    </div>
  );
};

// The same setting was changed here and on another device. Nobody but the family knows which one is right.
export const ConflictSheet = () => {
  const texts = useTexts();
  const { save, both, draft } = useSettings();
  const names = useNames();
  if (save.step !== 'asking' || !both.length) return null;
  const questions = new Map();
  both.forEach(({ path, mine, theirs }) => {
    const module = typeAt(draft, path);
    const home = homeOf(path, module);
    const isGone = mine === undefined || theirs === undefined;
    if (!questions.has(home.key)) questions.set(home.key, { home, mine, theirs, name: isGone ? names[home.thing] || (mine ?? theirs)?.name || home.thing : changeText({ ...home, module }, names, texts) });
  });
  return (
    <Sheet title={texts.shell.both.title} onClose={settings.rest} footer={<Button kind="quiet" onClick={settings.rest}>{texts.shell.both.later}</Button>}>
      <p className="text-soft">{texts.shell.both.text}</p>
      <div className="grid gap-5">{[...questions.values()].map((question, index) => <Question key={question.home.key} {...question} isFirst={index === 0} />)}</div>
    </Sheet>
  );
};
