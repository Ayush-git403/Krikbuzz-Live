import { test } from 'node:test';
import assert from 'node:assert/strict';
import { facts, fallback, valid } from './summaryFacts.ts';
import type { Ball } from './score.ts';

const ball = (o: Partial<Ball>): Ball => ({ type: 'ball', seq: 1, gameNo: 1, innings: 1, over: 1, ball: 1,
  batter: 'Lions 1', bowler: 'Hawks 11', batRuns: 0, extraRuns: 0, extra: null, wicket: false, ...o });
const balls = [ball({ batRuns: 4 }), ball({ batRuns: 6 }), ball({ wicket: true })];

test('facts come from the balls', () => {
  const f = facts(balls, 1);
  assert.equal(f.runs, 10); assert.equal(f.fours, 1); assert.equal(f.sixes, 1);
  assert.deepEqual(f.topBowler, ['Hawks 11', 1]);
  assert.equal(fallback(f).highlights.length, 3);
});

test('invented numbers are rejected', () => {
  const f = facts(balls, 1);
  assert.equal(valid(fallback(f), f), true);
  assert.equal(valid({ summary: 'Lions scored 99.', highlights: ['a', 'b', 'c'] }, f), false);
});
