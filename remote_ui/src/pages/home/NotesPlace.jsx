import { useMemo } from 'react';
import { useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { showPlace } from '../mirror/actions.js';
import { isShown, placeFor } from '../mirror/parts.js';

// A mirror that has no tile for the notes. It is offered, and nothing changes before somebody saves it.
//   side  how the mirror hangs
export const NotesPlace = ({ side }) => {
  const { home: { write: { place: texts } } } = useTexts();
  const { draft, moduleTypes } = useSettings();
  const isChosen = isShown(draft, side, 'notes');
  const place = useMemo(() => (isChosen ? null : placeFor(draft, moduleTypes, side, 'notes')), [draft, moduleTypes, side, isChosen]);
  if (isChosen) return <Notice tone="amber" title={texts.isChosen}>{texts.isChosenText}</Notice>;
  const button = place ? <Button onClick={() => showPlace(place)}>{place.how === 'turns' ? texts.addToSlides : texts.choose}</Button> : <Button to="mirror">{texts.toMirror}</Button>;
  return <Notice tone="amber" title={texts.title} action={button}>{texts[place?.how ?? 'full']}</Notice>;
};
