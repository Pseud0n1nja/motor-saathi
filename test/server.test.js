import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

delete process.env.ANTHROPIC_API_KEY;
const { server } = await import('../server.js');
let base;
before(() => new Promise((r) => server.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); })));
after(() => new Promise((r) => server.close(r)));

test('serves the app without any keys', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Motor Saathi/);
  for (const f of ['/js/app.js', '/js/nlu.js', '/js/dialog.js', '/js/pump.js', '/js/voice.js', '/js/replies.js', '/styles.css']) {
    const r = await fetch(base + f);
    assert.equal(r.status, 200, f);
  }
});

test('reports "key not set" for the Claude fallback', async () => {
  const cfg = await (await fetch(`${base}/api/config`)).json();
  assert.equal(cfg.llm, false);
  const r = await fetch(`${base}/api/understand`, { method: 'POST', body: JSON.stringify({ text: 'x' }) });
  assert.equal(r.status, 501);
  assert.equal((await r.json()).error, 'key not set');
});

test('blocks path traversal', async () => {
  const r = await fetch(`${base}/..%2Fserver.js`);
  assert.notEqual(r.status, 200);
});
