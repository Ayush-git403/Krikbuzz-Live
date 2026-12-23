import { scorecard, type Ball } from './score.ts';
import { facts } from './summaryFacts.ts';

export type Query = { intent: string; player?: string | null; innings?: number | null };
export const REFUSAL = "I can't answer that from this match's data.";

// every number in an answer is calculated here, never by the LLM
export function answer({ intent, player, innings }: Query, all: Ball[]) {
  const balls = innings ? all.filter(b => b.innings === innings) : all;
  const card = scorecard(balls).at(-1);
  if (!card) return 'There is no data for that yet.';
  const name = player ? all.flatMap(b => [b.batter, b.bowler])
    .find(n => n.toLowerCase() === player.toLowerCase()) : undefined;
  if (player && !name) return REFUSAL;

  const tally = (key: 'batter' | 'bowler', value: (b: Ball) => number) => {
    const totals = new Map<string, number>();
    for (const b of balls) totals.set(b[key], (totals.get(b[key]) ?? 0) + value(b));
    return totals;
  };
  const top = (totals: Map<string, number>, unit: string) => {
    const best = Math.max(0, ...totals.values());
    if (!best) return `No ${unit} yet.`;
    const names = [...totals].filter(([, v]) => v === best).map(([n]) => n);
    return `${names.join(' and ')}: ${best} ${unit}.`;
  };
  const count = (test: (b: Ball) => boolean) => balls.filter(test).length;
  const mine = (b: Ball) => !name || b.batter === name;

  switch (intent) {
    case 'score': return `Innings ${card.innings}: ${card.runs}/${card.wickets} after ${card.overs} overs.`;
    case 'run_rate': return `The run rate in innings ${card.innings} is ${card.runRate}.`;
    case 'top_scorer': return top(tally('batter', b => b.batRuns), 'runs');
    case 'top_wicket_taker': return top(tally('bowler', b => Number(b.wicket)), 'wickets');
    case 'player_runs':
      return name ? `${name} has ${tally('batter', b => b.batRuns).get(name) ?? 0} runs.` : REFUSAL;
    case 'player_wickets':
      return name ? `${name} has ${tally('bowler', b => Number(b.wicket)).get(name) ?? 0} wickets.` : REFUSAL;
    case 'fours': return `Fours${name ? ` by ${name}` : ''}: ${count(b => mine(b) && b.batRuns === 4)}.`;
    case 'sixes': return `Sixes${name ? ` by ${name}` : ''}: ${count(b => mine(b) && b.batRuns === 6)}.`;
    case 'last_wicket': {
      const w = [...balls].reverse().find(b => b.wicket);
      return w ? `${w.batter} was out to ${w.bowler} in over ${w.over}.` : 'No wickets yet.';
    }
    case 'summary': {
      const f = facts(all, card.innings);
      const scorer = f.topScorer ? ` Top scorer: ${f.topScorer[0]} with ${f.topScorer[1]}.` : '';
      const bowler = f.topBowler ? ` Most wickets: ${f.topBowler[0]} with ${f.topBowler[1]}.` : '';
      return `${f.team} are ${f.runs}/${f.wickets} after ${f.overs} overs (run rate ${f.runRate}).${scorer} ${f.fours} fours and ${f.sixes} sixes.${bowler}`;
    }
    case 'target': {
      const [first, second] = scorecard(all);
      return second ? `The target is ${first.runs + 1}.` : 'There is no target until the second innings.';
    }
    default: return REFUSAL;
  }
}
