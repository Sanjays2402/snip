import assert from 'node:assert/strict';
import { test } from 'node:test';

import { generateApiKey, hashIp, hashToken, isBot } from '../src/utils/helpers.js';

test('bots are recognised, browsers are not', () => {
  assert.equal(isBot('Mozilla/5.0 (compatible; Googlebot/2.1)'), true);
  assert.equal(isBot('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0'), false);
});

test('IP addresses are stored as a hash', () => {
  assert.equal(hashIp('192.0.2.1'), hashIp('192.0.2.1'));
  assert.notEqual(hashIp('192.0.2.1'), hashIp('192.0.2.2'));
  assert.doesNotMatch(hashIp('192.0.2.1'), /192/);
});

test('API keys are unique, and only their hash is stable', () => {
  const key = generateApiKey();
  assert.match(key, /^snip_[\w-]{43}$/);
  assert.notEqual(key, generateApiKey());
  assert.equal(hashToken(key), hashToken(key));
});
