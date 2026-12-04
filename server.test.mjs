import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('private review, release and withdrawal through the HTTP API', { timeout: 15000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'weltblick-'));
  const server = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, WELTBLICK_HOST: '127.0.0.1', WELTBLICK_PORT: '0', WELTBLICK_DATA: dir, WELTBLICK_NO_REFRESH: '1' },
    stdio: ['ignore', 'pipe', 'inherit']
  });
  const closed = once(server, 'close');
  t.after(async () => {
    server.kill();
    await closed;
    await Promise.all(['access-key', 'weltblick.json', 'weltblick.json.tmp'].map(file =>
      rm(join(dir, file), { force: true })));
    await rmdir(dir);
  });
  let stdout = '';
  for await (const chunk of server.stdout) {
    stdout += chunk;
    if (/http:\/\/localhost:\d+\/#.{32}/.test(stdout)) break;
  }
  const [, port, token] = /localhost:(\d+)\/#([\w-]{32})/.exec(stdout);
  const base = 'http://127.0.0.1:' + port;
  const call = (path, data) => fetch(base + '/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: data && JSON.stringify(data)
  });
  assert.equal((await fetch(base + '/api/state')).status, 401);
  assert.match(await (await fetch(base)).text(), /Deutschland/);
  const first = await (await call('article', { title: 'German MPs approve spending', url: 'https://www.theguardian.com/world/example' })).json();
  const second = await (await call('article', { title: 'German MPs approve spending', url: 'https://www.france24.com/en/europe/example' })).json();
  const state = await (await call('state')).json();
  const [a, b] = [first, second].map(item => state.articles.find(article => article.id === item.id));
  const evidence = [a, b].map(article => ({ id: article.id, revision: article.revision, status: 'supports', origin: 'Reuters' }));
  const review = { claim: 'Der Bundestag stimmte dem Paket zu.', relation: 'Abstimmung in Berlin', date: '2025-03-18', publish: true, evidence };
  assert.equal((await call('review', review)).status, 400);
  evidence[1].origin = 'Eigene Beobachtung vor Ort';
  assert.equal((await call('review', { ...review, conflict: true })).status, 400);
  assert.equal((await call('review', review)).status, 200);
  assert.equal((await (await call('state')).json()).reviews[0].status, 'published');
  assert.equal((await call('withdraw', { id: first.id })).status, 200);
  const [returned] = (await (await call('state')).json()).reviews;
  assert.equal(returned.status, 'draft');
  assert.match(returned.notice, /erneut prüfen/);
});
