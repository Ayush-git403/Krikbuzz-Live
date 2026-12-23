import WebSocket from 'ws';
const base = 'wss://krikbuzz-live-production-ebc3d2fc.up.railway.app/ws?matchId=demo';
const http = 'https://krikbuzz-live-production-ebc3d2fc.up.railway.app/api/matches';
const since = (await (await fetch(http)).json()).matches[0].since;
const seen = new Map(), got = [];
const clients = Array.from({ length: 50 }, (_, i) => {
  got[i] = [];
  const ws = new WebSocket(`${base}&since=${since}`);
  ws.on('message', d => {
    const m = JSON.parse(d);
    if (m.type !== 'ball') return;
    got[i].push(m.seq);
    if (!seen.has(m.seq)) seen.set(m.seq, []);
    seen.get(m.seq).push(Date.now());
  });
  ws.on('error', e => console.log('client', i, e.message));
  return ws;
});
await new Promise(r => setTimeout(r, 30000));
const live = [...seen.keys()].sort((a, b) => a - b).slice(-8, -1);
const spread = Math.max(...live.map(s => Math.max(...seen.get(s)) - Math.min(...seen.get(s))));
const gaps = got.filter(l => !l.length || l.some((s, j) => j && s !== l[j - 1] + 1)).length;
console.log({ connected: got.filter(l => l.length).length, worstSpreadMs: spread, clientsWithGaps: gaps });
clients.forEach(c => c.close());
