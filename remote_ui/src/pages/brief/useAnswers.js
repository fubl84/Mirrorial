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
const contentOf = ({ createdAt, ...rule }) => plain(rule);

// An answer can get lost after the mirror has done what it was asked for. Then its rules say so.
//   isDone  (rules of the mirror) -> whether it has
const makeSure = async (action, isDone) => {
  try {
    return await action();
  } catch (error) {
    if (error.isSilent && isDone(await fetchRules().catch(() => null))) return {};
    throw error;
  }
};

// Saves what the family says about entries, at once. Every step answers with an outcome: how the card looked before and
// after, and the way back.
//   -> { rule?, isDeleted?, at?, before?, after?, undo }
//   refresh  () -> void, reads what the mirror has now
export const useAnswers = (refresh) => useMemo(() => {
  const post = async (rule) => {
    const later = rule.journey && rule.match.start ? secondMorning(rule.match) : null;
    const laterBefore = later > Date.now() ? await cardAt(later) : null;
    const { at, before, after } = await makeSure(
      () => saveRule(rule),
      (rules) => rules?.some((stored) => stored.id === rule.id && isSame(contentOf(stored), contentOf(rule))),
    );
    const laterAfter = laterBefore && isSame(before, after) ? await cardAt(later) : null;
    refresh();
    return laterAfter && !isSame(laterBefore, laterAfter)
      ? { rule, at: later, before: laterBefore, after: laterAfter }
      : { rule, at, before, after };
  };
  const drop = async (id) => {
    await makeSure(() => deleteRule(id), (rules) => rules?.every((stored) => stored.id !== id));
    refresh();
  };

  return {
    // changes: the fields that were chosen, undefined takes one away. edited: the rule that was opened to change it
    save: async (match, changes, edited) => {
      // Read again, because another device may have answered in the meantime.
      const rules = await fetchRules();
      const stored = edited ? rules.find(({ id }) => id === edited.id) : ruleFor(rules, match);
      const before = stored && plain(stored);
      // Somebody else may have deleted the rule that is open here. With what was changed it comes back.
      const known = before ?? (edited && plain(edited));
      const rule = {
        id: newRuleId(),
        origin: 'answer',
        ...known,
        enabled: edited ? known.enabled : true,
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
