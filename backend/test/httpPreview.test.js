const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');
const zlib = require('node:zlib');
const express = require('express');
const { registerPreviewRoutes } = require('../src/preview');
const { securityHeaders } = require('../src/security');

let dir;
let server;

const put = (name, text) => {
  const file = path.join(dir, 'dist', `${name}.gz`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, zlib.gzipSync(text));
};

// As a browser: the path goes out as it is written here, and nothing is unpacked or followed.
const ask = (address, method = 'GET') => new Promise((resolve, reject) => {
  http.request({ port: server.address().port, path: address, method, headers: { 'accept-encoding': 'gzip' } }, (res) => {
    const chunks = [];
    res.on('data', (chunk) => chunks.push(chunk));
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
  }).on('error', reject).end();
});

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-preview-'));
  put('secret', 'not for you');
  const app = express();
  app.use(securityHeaders);
  registerPreviewRoutes(app, { paths: { publicUi: path.join(dir, 'dist') } });
  app.get('*', (req, res) => res.send('the settings page'));
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('without the files of the picture the answer is 404, and not the settings page', async () => {
  for (const address of ['/preview', '/preview/', '/preview/3f2c1ab/', '/preview/3f2c1ab/main.dart.js']) {
    const answer = await ask(address);
    assert.equal(answer.status, 404, address);
    assert.equal(answer.body.length, 0, address);
    assert.equal(answer.headers['cache-control'], 'no-store', address);
  }
});

test('the files of the picture', async (t) => {
  put('preview/3f2c1ab/index.html', '<!DOCTYPE html>picture');
  put('preview/3f2c1ab/main.dart.js', 'run()');
  put('preview/3f2c1ab/canvaskit/canvaskit.wasm', 'wasm');
  put('preview/3f2c1ab/assets/NOTICES', 'thanks');

  await t.test('/preview/ goes on to the present version, and is asked again each time', async () => {
    for (const method of ['GET', 'HEAD']) {
      const answer = await ask('/preview/', method);
      assert.equal(answer.status, 302);
      assert.equal(answer.headers.location, '/preview/3f2c1ab/');
      assert.equal(answer.headers['cache-control'], 'no-store');
    }
  });

  await t.test('a file goes out as it lies there, and says what it is', async () => {
    const expected = {
      '/preview/3f2c1ab/': ['text/html; charset=utf-8', '<!DOCTYPE html>picture'],
      '/preview/3f2c1ab/main.dart.js': ['application/javascript; charset=utf-8', 'run()'],
      '/preview/3f2c1ab/canvaskit/canvaskit.wasm': ['application/wasm', 'wasm'],
      '/preview/3f2c1ab/assets/NOTICES': ['text/plain; charset=utf-8', 'thanks'],
    };
    for (const [address, [type, text]] of Object.entries(expected)) {
      const answer = await ask(address);
      assert.equal(answer.status, 200, address);
      assert.equal(answer.headers['content-type'], type, address);
      assert.equal(answer.headers['content-encoding'], 'gzip', address);
      assert.equal(zlib.gunzipSync(answer.body).toString(), text, address);
    }
  });

  await t.test('the browser keeps a file for good and may show it in a frame of the same address', async () => {
    const { headers } = await ask('/preview/3f2c1ab/main.dart.js');
    assert.equal(headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal(headers['x-frame-options'], 'SAMEORIGIN');
    assert.equal((await ask('/')).headers['x-frame-options'], 'DENY');
  });

  await t.test('nothing outside of the folder', async () => {
    for (const address of ['/preview/../secret', '/preview/%2e%2e/secret', '/preview/3f2c1ab/..%2f..%2fsecret', '/preview/%00']) {
      const answer = await ask(address);
      assert.ok(answer.status >= 400, `${address}: ${answer.status}`);
      assert.ok(!answer.body.includes('not for you') && answer.headers['content-encoding'] === undefined, address);
    }
  });
});
