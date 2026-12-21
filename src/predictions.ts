import { db } from './db.ts';
import { points } from './score.ts';

export async function settleOver(matchId: string, gameNo: number, innings: number, over: number, runs: number) {
  for (const bucket of ['0-5', '6-10', '11+'] as const) {
    await db.query(
      `UPDATE predictions SET points=$1
       WHERE match_id=$2 AND game_no=$3 AND innings=$4 AND over=$5 AND bucket=$6`,
      [points(bucket, runs), matchId, gameNo, innings, over, bucket]);
  }
}

export async function leaderboard(matchId: string) {
  const { rows } = await db.query(
    `SELECT u.id AS "userId", u.name, SUM(p.points)::int AS points,
            RANK() OVER (ORDER BY SUM(p.points) DESC)::int AS rank
     FROM predictions p JOIN users u ON u.id=p.user_id
     WHERE p.match_id=$1 AND p.points IS NOT NULL
     GROUP BY u.id ORDER BY points DESC, u.name LIMIT 50`, [matchId]);
  return rows;
}
