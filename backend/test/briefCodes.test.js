const test = require('node:test');
const assert = require('node:assert/strict');

const { startServer } = require('./helpers/server');

// What the brief refuses has a code. The page says it in the language of the person who looks at it.

let server;
test.before(async () => { server = await startServer({ trustLocal: false }); });
test.after(async () => { await server.close(); });

const ask = (method, path, body) => server.request(method, path, { token: server.token, body });
const words = { scope: 'words', words: ['Kino'] };

test('every refusal says with a code what is wrong', async () => {
  const { json } = await ask('GET', '/api/household');
  await ask('POST', '/api/household', { ...json, members: [{ id: 'm1', name: 'Mia', tags: ['Judo'] }] });
  const [{ id }] = (await ask('GET', '/api/brief/rules')).json.rules;
  const refusals = [
    [400, 'no_match', ['POST', '/api/brief/rules', { rule: { hide: true } }]],
    [400, 'sentence_too_long', ['POST', '/api/brief/rules', { rule: { match: words, remind: 'x'.repeat(51) } }]],
    [400, 'word_of_person', ['POST', '/api/brief/rules', { rule: { id, match: words, hide: true } }]],
    [404, 'no_such_rule', ['DELETE', '/api/brief/rules/gone']],
    [400, 'time_out_of_reach', ['GET', '/api/brief/explain?at=soon']],
    [404, 'no_such_source', ['POST', '/api/brief/sources/nobody/test']],
  ];
  for (const [status, code, request] of refusals) {
    const answer = await ask(...request);
    assert.deepEqual([answer.status, answer.json.code], [status, code], request.slice(0, 2).join(' '));
  }
});
