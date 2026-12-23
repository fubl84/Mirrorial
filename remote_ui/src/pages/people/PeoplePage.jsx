import { useTexts } from '../../texts/index.js';
import { Columns } from '../../ui/Card.jsx';
import { Page } from '../../ui/Page.jsx';
import { People } from './People.jsx';
import { Places } from './Places.jsx';

export const PeoplePage = () => {
  const { people } = useTexts();
  return (
    <Page address="people" title={people.title} sub={people.sub}>
      <Columns>
        <People />
        <Places />
      </Columns>
    </Page>
  );
};
