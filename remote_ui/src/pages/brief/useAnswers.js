import { useMemo } from 'react';
import { isSame } from '../../settings/merge.js';
import { deleteRule, fetchCard, fetchRules, saveRule } from './briefApi.js';
import { newRuleId, ruleFor } from './rules.js';

// The mirror compares the evening before an entry and its first morning. A trip often shows itself on its second morning.
const secondMorning = ({ start }) => {
  const time = new Date(start);
  time.setDate(time.getDate() + 1);
  time.setHours(7, 0, 0, 0);
  return time;
};
// null: not known. The answer itself does not depend on it.
const cardAt = (at) => fetchCard(at).then(({ card }) => card, () => null);
const plain = ({ hits, ...rule }) => rule;

// Saves what the family says about entries, at once. Every step answers with an outcome: how the card looked before and
// after, and the way back.
//   -> { rule?, isDeleted?, at?, before?, after?, undo }
//   refresh  () -> void, reads what the mirror has now
export const useAnswers = (refresh) => useMemo(() => {
  const post = async (rule) => {
    const later = rule.journey && rule.match.start ? secondMorning(rule.match) : null;
    const laterBefore = later > Date.now() ? await cardAt(later) : null;
    const { at, before, after } = await saveRule(rule);
    const laterAfter = laterBefore && isSame(before, after) ? await cardAt(later) : null;
    refresh();
    return laterAfter && !isSame(laterBefore, laterAfter)
      ? { rule, at: later, before: laterBefore, after: laterAfter }
      : { rule, at, before, after };
  };
  const drop = async (id) => {
    await deleteRule(id);
    refresh();
  };

  return {
    // changes: the fields that were chosen, undefined takes one away. edited: the rule that was opened to change it
    save: async (match, changes, edited) => {
      // Read again, because another device may have answered in the meantime.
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
      return { ...await post(rule), undo: () => (before ? post(before) : drop(rule.id)) };
    },
    remove: async (rule) => {
      await drop(rule.id);
      return { isDeleted: true, undo: () => post(plain(rule)) };
    },
  };
}, [refresh]);
