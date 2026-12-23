import { scorecard, type Ball } from './score.ts';

type Tally = Map<string, number>;
const add = (m: Tally, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);
const best = (m: Tally) => [...m].sort((a, b) => b[1] - a[1])[0] as [string, number] | undefined;

// every figure here is calculated from stored balls; the LLM only words them
export function facts(balls: Ball[], innings: number) {
  const list = balls.filter(b => b.innings === innings);
  const card = scorecard(list)[0];
  const batters: Tally = new Map(), bowlers: Tally = new Map(), overs: Tally = new Map();
  for (const b of list) {
    add(batters, b.batter, b.batRuns);
    if (b.wicket) add(bowlers, b.bowler, 1);
    add(overs, String(b.over), b.batRuns + b.extraRuns);
  }
  return {
    team: innings === 1 ? 'Lions' : 'Hawks', runs: card.runs, wickets: card.wickets,
    overs: card.overs, runRate: card.runRate,
    topScorer: best(batters), topBowler: best(bowlers), bestOver: best(overs),
    fours: list.filter(b => b.batRuns === 4).length, sixes: list.filter(b => b.batRuns === 6).length,
  };
}
export type Facts = ReturnType<typeof facts>;

export function fallback(f: Facts) {
  const third = f.topBowler
    ? `${f.topBowler[0]} took ${f.topBowler[1]} wickets.`
    : `The best over was over ${f.bestOver?.[0]}, with ${f.bestOver?.[1]} runs.`;
  return {
    summary: `${f.team} finished on ${f.runs}/${f.wickets} after ${f.overs} overs, a run rate of ${f.runRate}.`,
    highlights: [`${f.topScorer?.[0]} top-scored with ${f.topScorer?.[1]} runs.`, `${f.fours} fours and ${f.sixes} sixes.`, third],
  };
}

// accept the LLM's text only if it has 3 highlights and no number that is not in the facts
export function valid(out: any, f: Facts) {
  if (typeof out?.summary !== 'string' || !Array.isArray(out.highlights) || out.highlights.length !== 3) return false;
  if (!out.highlights.every((h: unknown) => typeof h === 'string')) return false;
  const known = new Set(JSON.stringify(f).match(/\d+(\.\d+)?/g));
  const used: string[] = [out.summary, ...out.highlights].join(' ').match(/\d+(\.\d+)?/g) ?? [];
  return used.every(n => known.has(n));
}
