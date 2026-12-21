import { db } from './db.ts';
import { broadcast } from './hub.ts';
import { isLegal, type Ball } from './score.ts';

export const MATCH_ID = 'demo';
const TEAMS = [1, 2].map(t => Array.from({ length: 11 }, (_, i) => `${t === 1 ? 'Lions' : 'Hawks'} ${i + 1}`));
const OUTCOMES = [0,0,0,0,0,0,1,1,1,1,1,1,1,2,2,3,4,4,4,6,6,'W','W','wd','nb'] as const;

let seq = 0, gameNo = 0;
let s: ReturnType<typeof fresh>;
const fresh = (innings = 1, target = Infinity) =>
  ({ innings, target, runs: 0, wickets: 0, legal: 0, striker: 0, other: 1, next: 2 });

async function step() {
  const batting = TEAMS[s.innings - 1], bowling = TEAMS[2 - s.innings];
  const o = OUTCOMES[Math.floor(Math.random() * OUTCOMES.length)];
  const extra = o === 'wd' || o === 'nb' ? o : null;
  const ball: Ball = {
    type: 'ball', seq: seq + 1, gameNo, innings: s.innings,
    over: Math.floor(s.legal / 6) + 1, ball: (s.legal % 6) + (extra ? 0 : 1),
    batter: batting[s.striker], bowler: bowling[10 - (Math.floor(s.legal / 6) % 5)],
    batRuns: typeof o === 'number' ? o : 0, extraRuns: extra ? 1 : 0, extra, wicket: o === 'W',
  };
  // save first: nothing is broadcast that could not be replayed
  await db.query('INSERT INTO balls (match_id,seq,game_no,data) VALUES ($1,$2,$3,$4)',
    [MATCH_ID, ball.seq, gameNo, ball]);
  seq = ball.seq;
  broadcast(MATCH_ID, ball);

  s.runs += ball.batRuns + ball.extraRuns;
  if (isLegal(ball)) s.legal++;
  if (ball.batRuns % 2) [s.striker, s.other] = [s.other, s.striker];
  if (ball.wicket) { s.wickets++; s.striker = s.next++; }
  if (isLegal(ball) && s.legal % 6 === 0) [s.striker, s.other] = [s.other, s.striker];

  if (s.legal === 120 || s.wickets === 10 || s.runs >= s.target) {
    if (s.innings === 1) s = fresh(2, s.runs + 1);
    else { gameNo++; s = fresh(); }
  }
  return ball;
}

// one ball at a time, even if an admin call arrives during a tick
let chain: Promise<unknown> = Promise.resolve();
export function simulate() {
  const result = chain.then(step);
  chain = result.catch(() => {});
  return result;
}

export async function startSim() {
  const { rows } = await db.query(
    'SELECT COALESCE(MAX(seq),0) seq, COALESCE(MAX(game_no),0) game FROM balls WHERE match_id=$1', [MATCH_ID]);
  seq = rows[0].seq; gameNo = rows[0].game + 1; s = fresh();
  const loop = async () => {
    await simulate().catch(e => console.error('sim', e));
    setTimeout(loop, 2500);
  };
  await loop();
}
