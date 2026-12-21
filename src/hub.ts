import type { Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { db } from './db.ts';
import type { Ball } from './score.ts';

type Client = { ws: WebSocket; matchId: string; last: number; queue: Ball[] | null };
const clients = new Set<Client>();

function send(c: Client, ball: Ball) {
  if (ball.seq <= c.last || c.ws.readyState !== WebSocket.OPEN) return;
  c.last = ball.seq;
  c.ws.send(JSON.stringify(ball));
}

export function broadcast(matchId: string, ball: Ball) {
  for (const c of clients) {
    if (c.matchId !== matchId) continue;
    if (c.queue) c.queue.push(ball); else send(c, ball);
  }
}

export function broadcastEvent(matchId: string, event: object) {
  const message = JSON.stringify(event);
  for (const c of clients) {
    if (c.matchId === matchId && c.ws.readyState === WebSocket.OPEN) c.ws.send(message);
  }
}

export async function ballsSince(matchId: string, since: number): Promise<Ball[]> {
  const { rows } = await db.query(
    'SELECT data FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq', [matchId, since]);
  return rows.map(r => r.data);
}

export function attachHub(server: Server) {
  new WebSocketServer({ server, path: '/ws' }).on('connection', async (ws, req) => {
    const q = new URL(req.url!, 'http://x').searchParams;
    const since = q.has('since') ? Number(q.get('since')) : null;
    if (q.get('matchId') !== 'demo' || (since !== null && !Number.isSafeInteger(since))) {
      return ws.close(1008, 'bad matchId or since');
    }
    // join first and queue live balls, so none slip between the query and going live
    const c: Client = { ws, matchId: 'demo', last: since ?? 0, queue: since === null ? null : [] };
    clients.add(c);
    ws.on('close', () => clients.delete(c));
    ws.on('error', () => clients.delete(c));
    if (since === null) return;
    try {
      for (const b of await ballsSince(c.matchId, since)) send(c, b);
      for (const b of c.queue!) send(c, b);
      c.queue = null;
    } catch {
      ws.close(1011, 'replay failed');
    }
  });
}
