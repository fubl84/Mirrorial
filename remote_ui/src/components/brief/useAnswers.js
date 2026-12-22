import { useMemo } from 'react';
import { deleteRule, fetchRules, saveRule, saveWords } from './briefApi';
import { newRuleId, ruleFor } from './rules';
import { matchText, ruleText } from './texts';

// Saves what the family says about entries. Every step answers with an outcome: what was done, how the card looked before
// and after, and the way back.
//   adopt  ({ eventHintRules, household? }) takes over what the mirror has now
export const useAnswers = ({ family, adopt }) => useMemo(() => {
  const post = async (rule) => {
    const { at, before, after, ...stored } = await saveRule(rule);
    adopt(stored);
    return { at, before, after };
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
      const text = `The rule is deleted. ${ruleText(rule, family)}`;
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
