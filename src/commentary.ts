import { llm } from './llm.ts';
import type { Ball } from './score.ts';

// AI writes a pool of lines in the background; picking one is instant, so balls never wait
const pool: Record<string, string[]> = {
  '0': ['Dot ball, {bowler} keeps {batter} quiet.'],
  '1': ['{batter} nudges a single off {bowler}.'],
  '2': ['{batter} comes back for a couple.'],
  '3': ['Superb running, {batter} takes three.'],
  '4': ['FOUR! {batter} finds the rope off {bowler}.'],
  '6': ['SIX! {batter} launches {bowler} into the stands.'],
  W: ['OUT! {bowler} gets {batter}.'],
  wd: ['Wide from {bowler}.'],
  nb: ['No ball from {bowler}.'],
};

// reject details the ball data does not contain
const CLAIMS = /\b(cover|midwicket|mid-on|mid-off|square|fine leg|third man|long[- ](on|off)|point|gully|slip|stumps|bowled|caught|lbw|run out|yorker|bouncer|wicket-?keeper|keeper|gutter|bat|edge|pad|skims?|foot)\b/i;
const BOUNDARY = /\b(boundary|rope|fence|stands|four|six|maximum)\b/i;

export async function refreshCommentary() {
  try {
    const text = await llm(
      `You write lively cricket commentary. Return only a JSON object with keys "0","1","2","3","4","6","W","wd","nb"
(runs off the bat, W = wicket, wd = wide, nb = no ball). Each value is an array of 6 short one-line comments
using the placeholders {batter} and {bowler}. State only the result and the player names, with excitement. Never describe the delivery, shot, bat contact, fielders or ball path. No digits, scores or statistics.`,
      'Write the lines.', 20_000, 4000);
    const lines = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    for (const key of Object.keys(pool)) {
      const good = (Array.isArray(lines[key]) ? lines[key] : []).filter(
        (l: unknown) => typeof l === 'string' && /\{(batter|bowler)\}/.test(l) && !/\d/.test(l) && !CLAIMS.test(l) && (key === '4' || key === '6' || !BOUNDARY.test(l)));
      if (good.length) pool[key] = good;
    }
  } catch (e) {
    console.error('commentary', e);
  }
}

export function comment(b: Ball) {
  const options = pool[b.wicket ? 'W' : b.extra ?? String(b.batRuns)];
  return options[Math.floor(Math.random() * options.length)]
    .replaceAll('{batter}', b.batter).replaceAll('{bowler}', b.bowler);
}
