import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Module } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import express from 'express';
import { db, pool } from '../src/config/database.js';
import { redis } from '../src/config/redis.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { incrementClickCount } from '../src/services/link.service.js';

// Execute Drizzle's click queries without requiring a PostgreSQL server in CI.
function clickDatabase(t: TestContext) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(`
    CREATE TABLE links (id TEXT PRIMARY KEY, click_count INTEGER, max_clicks INTEGER);
    INSERT INTO links VALUES ('once', 0, 1), ('partial', 2, 5), ('unlimited', 0, NULL);
  `);
  t.mock.method(pool, 'query', async ({ text }: { text: string }, [id]: string[]) => {
    const stmt = sqlite.prepare(text);
    if (text.startsWith('select')) return { rows: stmt.all({ $1: id }).map(Object.values) };
    const { changes } = stmt.run({ $1: id });
    return { rowCount: changes };
  });
  return sqlite;
}

test('click updates respect partially used and unlimited links', async (t) => {
  const sqlite = clickDatabase(t);
  for (const [id, allowed, total] of [
    ['once', 1, 1],
    ['partial', 3, 5],
    ['unlimited', 10, 10],
  ] as const) {
    const results = await Promise.all(Array.from({ length: 10 }, () => incrementClickCount(id)));
    const row = sqlite.prepare('SELECT click_count FROM links WHERE id = ?').get(id);
    assert.equal(row?.click_count, total, id);
    assert.equal(results.filter(Boolean).length, allowed, id);
  }
});

test('parallel GET and verify requests share one limit despite a stale cached count', async (t) => {
  clickDatabase(t);
  const cached = {
    id: 'partial',
    url: 'https://example.invalid/',
    passwordHash: null,
    expiresAt: null,
    maxClicks: 5,
    clickCount: 0,
    isActive: true,
    isPermanent: true,
  };
  t.mock.method(redis, 'get', async () => JSON.stringify(cached));
  t.mock.method(db.query.links, 'findFirst', async () => undefined);
  const record = t.mock.fn(async () => {});
  t.mock.method(db, 'insert', () => ({ values: record }));

  // Importing the real queues opens Redis connections immediately.
  const path = require.resolve('../src/jobs/queues.ts');
  const queues = new Module(path);
  const enqueue = t.mock.fn(async () => {});
  queues.exports = { geoLookupQueue: { add: enqueue } };
  queues.loaded = true;
  require.cache[path] = queues;
  t.after(() => {
    delete require.cache[path];
  });
  const { default: routes } = await import('../src/routes/redirect.routes.js');
  const app = express();
  app.use(express.json(), routes, errorHandler);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
  });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}/partial`;
  const get = (agent = 'browser') =>
    fetch(url, { redirect: 'manual', headers: { 'user-agent': agent } });
  const verify = () =>
    fetch(`${url}/verify`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'unused' }),
    });

  assert.equal((await get('Googlebot')).status, 301);
  const responses = await Promise.all(
    Array.from({ length: 10 }, (_, i) => (i % 2 ? get() : verify())),
  );
  assert.equal(responses.filter((r) => r.status === 301).length, 3);
  assert.equal(responses.filter((r) => r.status === 410).length, 7);
  assert.ok(responses.every((r) => r.headers.get('cache-control') === 'no-store'));
  assert.equal((await get('Googlebot')).status, 410);
  assert.equal(record.mock.callCount(), 3);
  assert.equal(enqueue.mock.callCount(), 3);
});
