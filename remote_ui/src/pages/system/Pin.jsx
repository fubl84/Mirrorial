import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useHasPin } from '../../app/pin.js';
import { PinSheet } from '../../app/PinSheet.jsx';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';

export const Pin = () => {
  const { system: { pin: texts }, shell } = useTexts();
  const hasPin = useHasPin();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Card title={texts.title} help={hasPin === false ? texts.none : texts.help}>
      <Button icon={KeyRound} onClick={() => setIsOpen(true)}>{hasPin === false ? shell.pin.choose : shell.pin.chooseNew}</Button>
      {isOpen && <PinSheet onClose={() => setIsOpen(false)} />}
    </Card>
  );
};
