import { useMemo } from 'react';
import { isSame } from '../../settings/merge';
import { deleteRule, fetchCard, fetchRules, saveRule, saveWords } from './briefApi';
import { newRuleId, ruleFor } from './rules';
import { matchText, ruleText } from './texts';

// The mirror compares the evening before an entry and its first morning. A trip often shows itself on its second morning.
const secondMorning = ({ start }) => {
  const time = new Date(start);
  time.setDate(time.getDate() + 1);
  time.setHours(7, 0, 0, 0);
  return time;
};
// null: not known. The answer itself does not depend on it.
const cardAt = (at) => fetchCard({ at }).then(({ card }) => card, () => null);

// Saves what the family says about entries. Every step answers with an outcome: what was done, how the card looked before
// and after, and the way back.
//   adopt  ({ eventHintRules, household? }) takes over what the mirror has now
export const useAnswers = ({ family, adopt }) => useMemo(() => {
  const post = async (rule) => {
    const later = rule.journey && rule.match.start ? secondMorning(rule.match) : null;
    const laterBefore = later > Date.now() ? await cardAt(later) : null;
    const { at, before, after, ...stored } = await saveRule(rule);
    adopt(stored);
    const laterAfter = laterBefore && isSame(before, after) ? await cardAt(later) : null;
    return laterAfter && !isSame(laterBefore, laterAfter)
      ? { at: later, before: laterBefore, after: laterAfter }
      : { at, before, after };
  };
  const drop = async (id) => adopt(await deleteRule(id));
  const plain = ({ hits, ...rule }) => rule;

  return {
    // changes: the fields that were chosen, undefined takes one away. edited: the rule that was opened to change it
    save: async (match, changes, edited) => {
      // Read again, because another browser tab may have answered in the meantime.
      const rules = await fetchRules();
      const known = edited ? rules.find(({ id }) => id === edited.id) ?? edited : ruleFor(rules, match);
      const before = known && plain(known);
      const rule = {
        id: newRuleId(),
        origin: 'answer',
        ...before,
        enabled: edited ? before.enabled : true,
        match,
        ...changes,
        createdAt: undefined, // now
      };
      return {
        text: ruleText(rule, family),
        ...await post(rule),
        undo: () => (before ? post(before) : drop(rule.id)),
      };
    },

    setEnabled: async (rule, enabled) => ({
      text: `${matchText(rule.match)}: the rule is switched ${enabled ? 'on' : 'off'}.`,
      ...await post({ ...plain(rule), enabled }),
      undo: () => post(plain(rule)),
    }),

    remove: async (rule) => {
      const text = `This rule is deleted: ${ruleText(rule, family)}`;
      if (rule.origin !== 'profile') {
        await drop(rule.id);
        return { text, undo: () => post(plain(rule)) };
      }
      const { id, tags } = family.members.find((member) => member.id === rule.people[0]);
      await drop(rule.id);
      return { text, undo: async () => adopt({ household: await saveWords(id, tags) }) };
    },
  };
}, [family, adopt]);
