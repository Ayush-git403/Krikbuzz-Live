import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answer, REFUSAL } from './answers.ts';
import type { Ball } from './score.ts';

const balls: Ball[] = [{ type: 'ball', seq: 1, gameNo: 1, innings: 1, over: 1, ball: 1,
  batter: 'Lions 1', bowler: 'Hawks 11', batRuns: 4, extraRuns: 0, extra: null, wicket: false }];

test('answers from data and refuses the rest', () => {
  assert.equal(answer({ intent: 'top_scorer' }, balls), 'Lions 1: 4 runs.');
  assert.equal(answer({ intent: 'player_runs', player: 'Kohli' }, balls), REFUSAL);
  assert.equal(answer({ intent: 'unsupported' }, balls), REFUSAL);
});
