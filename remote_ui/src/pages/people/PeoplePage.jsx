import { useTexts } from '../../texts/index.js';
import { Page } from '../../ui/Page.jsx';
import { Calendars } from './Calendars.jsx';
import { People } from './People.jsx';
import { Places } from './Places.jsx';

export const PeoplePage = () => {
  const { people } = useTexts();
  return (
    <Page address="people" title={people.title} sub={people.sub}>
      {/* On a large screen the places stand below the people. The calendars are the longest list and have a column of their own. */}
      <div className="grid min-w-0 items-start gap-3.5 md:gap-[22px] xl:grid-cols-2 xl:grid-rows-[auto_1fr]">
        <People />
        <div className="min-w-0 xl:row-span-2"><Calendars /></div>
        <Places />
      </div>
    </Page>
  );
};
