import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

// Whether a server gives out the page for the phones as it is in this project. Whoever changes that page can read what is typed on it.
//
//   (cd ../remote_ui && npm run build:phone)
//   node compare.js https://notes.example.org        ends with 1 when something is different
//
// It has to run on another computer than the server. It sees what everybody gets. A server that gives a changed page only to some
// visitors is not found out by it.

const dist = fileURLToPath(new URL('./dist', import.meta.url));
const RULE = "script-src 'self'"; // of the Content-Security-Policy, so that no script of somebody else is added on the way
const PATIENCE = 20_000; // ms
const hashOf = (content) => createHash('sha256').update(content).digest('hex');

//   server  'https://notes.example.org'
//   folder  of the built page
//   -> what is different: [text]
export const compare = async (server, folder = dist) => {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/'));
  const differences = [];
  for (const file of ['', ...files]) {
    const answer = await fetch(new URL(`/${file}`, server), { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(PATIENCE) }).catch((error) => ({ status: error.message }));
    if (answer.status !== 200) differences.push(`/${file}: ${answer.status}`);
    else {
      if (hashOf(Buffer.from(await answer.arrayBuffer())) !== hashOf(readFileSync(join(folder, file || 'index.html')))) differences.push(`/${file}: it is another file`);
      if (!file && !answer.headers.get('content-security-policy')?.includes(RULE)) differences.push('/: the rules for the browser are missing');
    }
  }
  return differences;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , server] = process.argv;
  if (!server) throw new Error('Say which server: node compare.js https://notes.example.org');
  const differences = await compare(server);
  console.log(differences.length ? differences.join('\n') : 'The page is the one of this project.');
  process.exit(differences.length ? 1 : 0);
}
