import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import Module from 'node:module';
import { test } from 'node:test';

import { db } from '../src/config/database.js';
import { redis } from '../src/config/redis.js';
import type { WebhookDeliveryJobData } from '../src/jobs/queues.js';
import { links, webhookDeliveries } from '../src/models/schema.js';
import { createLinkSchema } from '../src/utils/validators.js';

test('single and bulk creation queue one link.created delivery per inserted link', async (t) => {
  // The real queues open connections on import. Substitute just the queue in this test process.
  const jobs: WebhookDeliveryJobData[] = [];
  let queueUnavailable = false;
  const path = require.resolve('../src/jobs/queues.ts');
  const queues = new Module(path);
  queues.exports = {
    webhookDeliveryQueue: {
      async add(_name: string, job: WebhookDeliveryJobData) {
        if (queueUnavailable) throw new Error('Queue unavailable');
        jobs.push(job);
      },
    },
  };
  require.cache[path] = queues;
  t.after(() => {
    delete require.cache[path];
  });

  const secret = randomBytes(32).toString('hex');
  const hook = { id: 'created', url: 'https://example.test/events', secret };
  t.mock.method(db.query.webhooks, 'findMany', async () => [
    { ...hook, events: ['link.created'] },
    { ...hook, id: 'clicks', events: ['link.clicked'] },
  ]);
  let duplicate = false;
  t.mock.method(db.query.links, 'findFirst', async () =>
    duplicate ? { id: 'id-single' } : undefined,
  );
  t.mock.method(redis, 'setex', async () => 'OK');
  const deliveries: string[] = [];
  t.mock.method(db, 'insert', (table: unknown) => ({
    values: (row: { shortCode: string; payload: string }) => ({
      returning: async () => {
        if (table === links) return [{ ...row, id: 'id-' + row.shortCode }];
        assert.equal(table, webhookDeliveries);
        deliveries.push(row.payload);
        return [{ id: 'delivery-' + deliveries.length, ...row }];
      },
    }),
  }));

  const { createLink, bulkCreateLinks } = await import('../src/services/link.service.js');
  const input = (customSlug: string) =>
    createLinkSchema.parse({ url: 'https://example.test', customSlug });
  await createLink('owner', input('single'));
  await bulkCreateLinks('owner', [input('first'), input('second')]);
  duplicate = true;
  await assert.rejects(createLink('owner', input('single')), /already taken/);

  assert.equal(jobs.length, 3);
  for (const [index, shortCode] of ['single', 'first', 'second'].entries()) {
    const job = jobs[index];
    assert.equal(job.webhookId, hook.id);
    assert.equal(job.url, hook.url);
    assert.ok(job.secret === secret);
    assert.equal(job.deliveryId, 'delivery-' + (index + 1));
    assert.equal(job.event, 'link.created');
    assert.equal(job.payload, deliveries[index]);
    const payload = JSON.parse(job.payload);
    assert.equal(payload.event, 'link.created');
    assert.ok(Number.isFinite(Date.parse(payload.timestamp)));
    assert.deepEqual(payload.data, { linkId: 'id-' + shortCode, shortCode });
  }

  // A failed enqueue must not report an already inserted link as a failed create.
  duplicate = false;
  queueUnavailable = true;
  const error = t.mock.method(console, 'error', () => {});
  const saved = await createLink('owner', input('saved'));
  assert.equal(saved.shortCode, 'saved');
  assert.equal(error.mock.callCount(), 1);
});
