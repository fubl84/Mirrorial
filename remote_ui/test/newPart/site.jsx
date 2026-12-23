import { Hand } from 'lucide-react';
import { MODULES } from '../../src/modules/index.js';
import { TEXTS } from '../../src/texts/index.js';
import { TextField } from '../../src/ui/fields.jsx';

// The real page and one kind of part more: what somebody writes for a new one, and nothing else (MODULE_DEVELOPMENT.md).

MODULES.greeting = {
  icon: Hand,
  Form: ({ path }) => <TextField path={`${path}/words`} label="Words" />,
  summary: ({ words }) => words || 'Nothing to say yet',
};
for (const { modules } of Object.values(TEXTS)) {
  modules.types.greeting = 'Greeting';
  modules.about.greeting = 'A few kind words';
}
import('../../src/main.jsx');
