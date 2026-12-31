import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { compare } from '../compare.js';

test('a page that is different from the one of the project is found', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'mirrorial-page-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  mkdirSync(join(folder, 'assets'));
  const files = { '/index.html': '<script src="/assets/a.js"></script>', '/assets/a.js': 'let a;' };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
  const served = { files: { ...files }, policy: "default-src 'none'; script-src 'self'" };
  const server = createServer((request, response) => {
    const text = served.files[request.url === '/' ? '/index.html' : request.url];
    response.writeHead(text === undefined ? 404 : 200, { 'Content-Security-Policy': served.policy }).end(text);
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  const look = () => compare(`http://127.0.0.1:${server.address().port}`, folder);

  assert.deepEqual(await look(), []);
  served.files['/assets/a.js'] = 'let a; fetch("//example.org")';
  assert.deepEqual(await look(), ['/assets/a.js: it is another file']);
  served.files = { ...files, '/index.html': `${files['/index.html']}<script src="/more.js"></script>` };
  assert.deepEqual(await look(), ['/: it is another file', '/index.html: it is another file']);
  delete served.files['/index.html'];
  served.policy = '';
  assert.deepEqual(await look(), ['/: 404', '/index.html: 404']);
  served.files = files;
  assert.deepEqual(await look(), ['/: the rules for the browser are missing']);
});
