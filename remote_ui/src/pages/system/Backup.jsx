import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { LoadBackupSheet } from './LoadBackupSheet.jsx';
import { SaveBackupSheet } from './SaveBackupSheet.jsx';

export const Backup = () => {
  const { system: { backup: texts } } = useTexts();
  const { changes } = useSettings();
  const [isSaving, setIsSaving] = useState(false);
  const [upload, setUpload] = useState(null);
  const input = useRef(null);
  const isWaiting = changes.length > 0;
  return (
    <Card title={texts.title} help={texts.help}>
      <div className="flex flex-wrap gap-2.5">
        <Button icon={Download} onClick={() => setIsSaving(true)}>{texts.download}</Button>
        <Button icon={Upload} isWaiting={isWaiting} onClick={() => input.current.click()}>{texts.load}</Button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={({ target }) => {
            setUpload(target.files[0] ?? null);
            target.value = ''; // so that the same file can be chosen again
          }}
        />
      </div>
      {isWaiting && <p className="mt-2 text-small font-semibold text-amber">{texts.saveFirst}</p>}
      {isSaving && <SaveBackupSheet onClose={() => setIsSaving(false)} />}
      {upload && <LoadBackupSheet upload={upload} onClose={() => setUpload(null)} />}
    </Card>
  );
};
