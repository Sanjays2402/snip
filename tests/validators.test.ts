import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  createLinkSchema,
  createWorkspaceSchema,
  paginationSchema,
  qrQuerySchema,
} from '../src/utils/validators.js';

test('a link only needs a URL, and gets safe defaults', () => {
  const link = createLinkSchema.parse({ url: 'https://example.com' });
  assert.deepEqual(link.tags, []);
  assert.equal(link.isPermanent, false);
});

test('bad links are refused', () => {
  const url = 'https://example.com';
  for (const input of [
    {},
    { url: 'not a url' },
    { url, customSlug: 'ab' },
    { url, customSlug: 'has space' },
    { url, customSlug: '../admin' },
    { url, maxClicks: 0 },
    { url, maxClicks: 1.5 },
    { url, tags: Array(11).fill('x') },
  ]) {
    assert.equal(createLinkSchema.safeParse(input).success, false, JSON.stringify(input));
  }
});

test('page numbers arrive as text and have limits', () => {
  assert.deepEqual(paginationSchema.parse({ page: '3', limit: '50' }), { page: 3, limit: 50 });
  assert.equal(paginationSchema.safeParse({ limit: '101' }).success, false);
  assert.equal(paginationSchema.safeParse({ page: '0' }).success, false);
});

test('QR colors must be hex colors', () => {
  assert.equal(qrQuerySchema.parse({}).size, 300);
  assert.equal(qrQuerySchema.safeParse({ fg_color: 'red' }).success, false);
});

test('workspace addresses are lowercase', () => {
  assert.equal(createWorkspaceSchema.safeParse({ name: 'Team', slug: 'my-team' }).success, true);
  assert.equal(createWorkspaceSchema.safeParse({ name: 'Team', slug: 'My Team' }).success, false);
});
