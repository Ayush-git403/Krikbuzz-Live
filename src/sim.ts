import { db } from './db.ts';
import { comment, refreshCommentary } from './commentary.ts';
import { broadcast, broadcastEvent } from './hub.ts';
import { summarise } from './summary.ts';
import { settleOver, leaderboard } from './predictions.ts';
import { isLegal, type Ball, type Bucket } from './score.ts';

export const MATCH_ID = 'demo';
const TEAMS = [1, 2].map(t => Array.from({ length: 11 }, (_, i) => `${t === 1 ? 'Lions' : 'Hawks'} ${i + 1}`));
const OUTCOMES = [0,0,0,0,0,0,1,1,1,1,1,1,1,2,2,3,4,4,4,6,6,'W','W','wd','nb'] as const;

let seq = 0, gameNo = 0;
let first = { runs: 0, wickets: 0 };

const wk = (n: number) => `${n} wicket${n === 1 ? '' : 's'}`;
function outcome(s: { runs: number; wickets: number; target: number }) {
  const lions = `${first.runs}/${first.wickets}`, hawks = `${s.runs}/${s.wickets}`;
  if (s.runs >= s.target) return { winner: 'Hawks', margin: `Hawks won by ${wk(10 - s.wickets)}`, lions, hawks };
  if (s.runs === first.runs) return { winner: 'Tie', margin: 'The match is tied', lions, hawks };
  return { winner: 'Lions', margin: `Lions won by ${first.runs - s.runs} runs`, lions, hawks };
}
let s: ReturnType<typeof fresh>;
const fresh = (innings = 1, target = Infinity) =>
  ({ innings, target, runs: 0, wickets: 0, legal: 0, striker: 0, other: 1, next: 2, over: 0, overRuns: 0 });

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
  ball.commentary = comment(ball);
  // save first: nothing is broadcast that could not be replayed
  await db.query('INSERT INTO balls (match_id,seq,game_no,data) VALUES ($1,$2,$3,$4)',
    [MATCH_ID, ball.seq, gameNo, ball]);
  seq = ball.seq;
  broadcast(MATCH_ID, ball);
  s.over = ball.over;
  s.overRuns += ball.batRuns + ball.extraRuns;

  s.runs += ball.batRuns + ball.extraRuns;
  if (isLegal(ball)) s.legal++;
  if (ball.batRuns % 2) [s.striker, s.other] = [s.other, s.striker];
  if (ball.wicket) { s.wickets++; s.striker = s.next++; }
  if (isLegal(ball) && s.legal % 6 === 0) [s.striker, s.other] = [s.other, s.striker];

  const overDone = isLegal(ball) && s.legal % 6 === 0;
  const inningsDone = s.legal === 120 || s.wickets === 10 || s.runs >= s.target;
  if (overDone || inningsDone) {
    // a scoring failure must not stop the match
    try {
      await settleOver(MATCH_ID, gameNo, s.innings, ball.over, s.overRuns);
      broadcastEvent(MATCH_ID, { type: 'leaderboard', leaderboard: await leaderboard(MATCH_ID) });
    } catch (e) { console.error('scoring', e); }
    s.overRuns = 0;
  }
  if (inningsDone) void summarise(MATCH_ID, gameNo, s.innings);

  if (s.legal === 120 || s.wickets === 10 || s.runs >= s.target) {
    if (s.innings === 1) { first = { runs: s.runs, wickets: s.wickets }; s = fresh(2, s.runs + 1); }
    else {
      broadcastEvent(MATCH_ID, { type: 'result', gameNo, ...outcome(s) });
      gameNo++; s = fresh();
    }
  }
  return ball;
}

// one ball at a time, even if an admin call arrives during a tick
let chain: Promise<unknown> = Promise.resolve();
function locked<T>(task: () => Promise<T>) {
  const result = chain.then(task);
  chain = result.catch(() => {});
  return result;
}
export const simulate = () => locked(step);

// shares the ball lock, so an over cannot start while a prediction is being saved
export function predict(userId: number, innings: number, over: number, bucket: Bucket) {
  return locked(async () => {
    const next = innings === s.innings ? s.over + 1 : innings === 2 && s.innings === 1 ? 1 : null;
    if (over !== next || over > 20) return 'closed' as const;
    const { rowCount } = await db.query(
      `INSERT INTO predictions (match_id,game_no,innings,over,user_id,bucket)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
      [MATCH_ID, gameNo, innings, over, userId, bucket]);
    return rowCount ? 'saved' as const : 'duplicate' as const;
  });
}

// re-read the database and start a fresh game, e.g. at boot or after another process wrote balls
async function resync() {
  const { rows } = await db.query(
    'SELECT COALESCE(MAX(seq),0) seq, COALESCE(MAX(game_no),0) game FROM balls WHERE match_id=$1', [MATCH_ID]);
  seq = rows[0].seq; gameNo = rows[0].game + 1; s = fresh();
}

export async function startSim() {
  await resync();
  void refreshCommentary();
  setInterval(refreshCommentary, 3_600_000);
  const loop = async () => {
    await simulate().catch(async e => {
      console.error('sim', e);
      await locked(resync).catch(() => {});
    });
    setTimeout(loop, 2500);
  };
  await loop();
}
