import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scorecard, points, type Ball } from './score.ts';

const b = (o: Partial<Ball>): Ball => ({ type: 'ball', seq: 1, gameNo: 1, innings: 1, over: 1, ball: 1,
  batter: 'A', bowler: 'B', batRuns: 0, extraRuns: 0, extra: null, wicket: false, ...o });

test('wides add runs but not balls', () => {
  const [s] = scorecard([b({ batRuns: 4 }), b({ extra: 'wd', extraRuns: 1 }), b({ wicket: true })]);
  assert.deepEqual(s, { innings: 1, runs: 5, wickets: 1, overs: '0.2', runRate: 15 });
});

test('prediction points', () => {
  assert.equal(points('0-5', 5), 10);
  assert.equal(points('0-5', 6), 3);
  assert.equal(points('0-5', 11), 0);
});
