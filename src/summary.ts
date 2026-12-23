import { db } from './db.ts';
import { llm } from './llm.ts';
import { broadcastEvent } from './hub.ts';
import { facts, fallback, valid } from './summaryFacts.ts';

const PROMPT = `You write a cricket innings summary from the facts given.
Return only JSON: {"summary": "one sentence", "highlights": ["...", "...", "..."]}.
Exactly 3 short highlights. Use only the facts and numbers provided; never add any other number or detail.`;

// runs in the background after an innings ends, so it can never hold up the feed
export async function summarise(matchId: string, gameNo: number, innings: number) {
  try {
    const { rows } = await db.query('SELECT data FROM balls WHERE match_id=$1 AND game_no=$2 ORDER BY seq', [matchId, gameNo]);
    const f = facts(rows.map(r => r.data), innings);
    let out = fallback(f);
    try {
      const text = await llm(PROMPT, JSON.stringify(f), 15_000, 1500);
      const parsed = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
      if (valid(parsed, f)) out = parsed;
    } catch (e) { console.error('summary LLM', e); }
    const data = { gameNo, innings, ...out };
    await db.query(
      'INSERT INTO summaries (match_id,game_no,innings,data) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
      [matchId, gameNo, innings, data]);
    broadcastEvent(matchId, { type: 'summary', summary: data });
  } catch (e) { console.error('summary', e); }
}
