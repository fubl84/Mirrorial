import { useTexts } from '../texts/index.js';

const COMMAND = 'cat ~/.config/mirrorial/access-token';

// No device shows the access token, so every field for it says where it is.
export const WhereToken = () => (
  <p className="text-small text-soft">{useTexts().shell.login.where} <code className="break-all rounded bg-raised px-1.5 py-0.5 text-ink">{COMMAND}</code></p>
);
