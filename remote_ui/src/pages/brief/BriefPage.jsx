import { useTexts } from '../../texts/index.js';
import { Stack } from '../../ui/Card.jsx';
import { Page } from '../../ui/Page.jsx';
import { MayShow } from './MayShow.jsx';
import { OnMirror } from './OnMirror.jsx';
import { Privacy } from './Privacy.jsx';
import { Questions } from './Questions.jsx';
import { RuleSheet } from './RuleSheet.jsx';
import { Rules } from './Rules.jsx';
import { BriefContext, useBriefData } from './useBrief.js';
import { WhatSheet } from './WhatSheet.jsx';

export const BriefPage = () => {
  const { brief } = useTexts();
  const data = useBriefData();
  const { sheet } = data;
  return (
    <BriefContext.Provider value={data}>
      <Page address="brief" title={brief.title} sub={brief.sub}>
        {/* On a phone the questions come first. On a large screen they stand at the top of the right column. */}
        <div className="grid min-w-0 items-start gap-3.5 md:gap-[22px] xl:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] xl:grid-rows-[auto_1fr]">
          <div className="min-w-0 xl:col-start-2 xl:row-start-1"><Questions /></div>
          <div className="min-w-0 xl:col-start-1 xl:row-span-2 xl:row-start-1"><Stack><OnMirror /><Rules /></Stack></div>
          <div className="min-w-0 xl:col-start-2 xl:row-start-2"><Stack><MayShow /><Privacy /></Stack></div>
        </div>
      </Page>
      {sheet?.kind === 'what' && <WhatSheet card={sheet.card} />}
      {sheet && sheet.kind !== 'what' && <RuleSheet key={sheet.rule?.id ?? sheet.event?.id ?? sheet.kind} about={sheet} />}
    </BriefContext.Provider>
  );
};
