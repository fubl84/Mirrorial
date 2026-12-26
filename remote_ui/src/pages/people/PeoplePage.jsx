import { useState } from 'react';
import { useTexts } from '../../texts/index.js';
import { Block } from '../../ui/Block.jsx';
import { Page } from '../../ui/Page.jsx';
import { Bins } from './Bins.jsx';
import { Calendars } from './Calendars.jsx';
import { People } from './People.jsx';
import { Places } from './Places.jsx';

export const PeoplePage = () => {
  const { people } = useTexts();
  const [adding, setAdding] = useState(null); // how the sheet for a new calendar begins
  return (
    <Page address="people" title={people.title} sub={people.sub}>
      {/* On a large screen the bins and the places stand below the people. The calendars are the longest list and have a column of their own. */}
      <div className="grid min-w-0 items-start gap-3.5 md:gap-[22px] xl:grid-cols-2 xl:grid-rows-[auto_auto_1fr]">
        <People />
        <div className="min-w-0 xl:row-span-3"><Calendars adding={adding} setAdding={setAdding} /></div>
        <Block id="bins"><Bins onAddCalendar={() => setAdding({ other: 'info', kind: 'bins' })} /></Block>
        <Places />
      </div>
    </Page>
  );
};
