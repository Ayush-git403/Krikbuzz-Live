export type Ball = {
  type: 'ball'; seq: number; gameNo: number; innings: number;
  over: number; ball: number; // over is 1-based; ball = legal balls so far in the over
  batter: string; bowler: string; batRuns: number; extraRuns: number;
  extra: 'wd' | 'nb' | null; wicket: boolean;
};

export const isLegal = (b: Ball) => b.extra === null;

export function scorecard(balls: Ball[]) {
  return [1, 2].flatMap(innings => {
    const list = balls.filter(b => b.innings === innings);
    if (!list.length) return [];
    const runs = list.reduce((n, b) => n + b.batRuns + b.extraRuns, 0);
    const wickets = list.filter(b => b.wicket).length;
    const legal = list.filter(isLegal).length;
    return [{
      innings, runs, wickets,
      overs: `${Math.floor(legal / 6)}.${legal % 6}`,
      runRate: legal ? Number((runs * 6 / legal).toFixed(2)) : 0,
    }];
  });
}
