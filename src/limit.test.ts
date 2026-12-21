import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rateLimiter } from './limit.ts';

test('5 messages per 10 seconds', () => {
  const allow = rateLimiter(5, 10_000);
  for (let i = 0; i < 5; i++) assert.equal(allow(1, i), true);
  assert.equal(allow(1, 5), false);
  assert.equal(allow(2, 5), true);
  assert.equal(allow(1, 10_000), true);
});
