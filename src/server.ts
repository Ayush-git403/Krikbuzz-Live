import { createServer } from 'node:http';
import express, { type RequestHandler } from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db, initDb } from './db.ts';
import { attachHub, ballsSince, broadcastEvent } from './hub.ts';
import { simulate, predict, startSim, MATCH_ID } from './sim.ts';
import { ask } from './ask.ts';
import { isAbusive } from './moderation.ts';
import { rateLimiter } from './limit.ts';
import { leaderboard } from './predictions.ts';
import { scorecard, BUCKETS } from './score.ts';

const secret = process.env.JWT_SECRET;
if (!secret) throw new Error('JWT_SECRET is required');

const app = express();
app.use(cors(), express.json({ limit: '10kb' }));

const session = (u: any) => {
  const user = { id: u.id, email: u.email, name: u.name, role: u.role };
  return { token: jwt.sign(user, secret, { expiresIn: '7d' }), user };
};

const requireRole = (role?: 'admin'): RequestHandler => (req, res, next) => {
  try {
    const user = jwt.verify(req.headers.authorization?.replace(/^Bearer /, '') ?? '', secret) as any;
    if (role && user.role !== role) return void res.status(403).json({ error: 'forbidden' });
    res.locals.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'unauthorized' });
  }
};

app.get('/api/health', (_req, res) => void res.json({ status: 'ok' }));

app.post('/api/auth/signup', async (req, res) => {
  const { email, password, name } = req.body ?? {};
  if (![email, password, name].every(v => typeof v === 'string' && v.trim()) || password.length < 6) {
    return void res.status(400).json({ error: 'email, name and a 6+ character password are required' });
  }
  const { rows } = await db.query(
    `INSERT INTO users (email,password_hash,name) VALUES ($1,$2,$3)
     ON CONFLICT (email) DO NOTHING RETURNING *`,
    [email.trim().toLowerCase(), await bcrypt.hash(password, 10), name.trim()]);
  if (!rows[0]) return void res.status(409).json({ error: 'email already registered' });
  res.status(201).json(session(rows[0]));
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  const { rows } = await db.query('SELECT * FROM users WHERE email=$1', [String(email).trim().toLowerCase()]);
  if (!rows[0] || !await bcrypt.compare(String(password), rows[0].password_hash)) {
    return void res.status(401).json({ error: 'wrong email or password' });
  }
  res.json(session(rows[0]));
});

app.get('/api/matches', async (_req, res) => {
  const { rows } = await db.query(
    `SELECT data FROM balls WHERE match_id=$1
     AND game_no=(SELECT MAX(game_no) FROM balls WHERE match_id=$1) ORDER BY seq`, [MATCH_ID]);
  res.json({ matches: [{ id: MATCH_ID, name: 'Lions vs Hawks', since: (rows[0]?.data.seq ?? 1) - 1, score: scorecard(rows.map(r => r.data)) }] });
});

app.get('/api/matches/:id/balls', async (req, res) => {
  const since = Number(req.query.since ?? 0);
  if (req.params.id !== MATCH_ID) return void res.status(404).json({ error: 'match not found' });
  if (!Number.isSafeInteger(since)) return void res.status(400).json({ error: 'bad since' });
  res.json({ balls: await ballsSince(MATCH_ID, since) });
});

app.post('/api/matches/:id/simulate', requireRole('admin'), async (req, res) => {
  if (req.params.id !== MATCH_ID) return void res.status(404).json({ error: 'match not found' });
  res.json({ ball: await simulate() });
});

app.post('/api/matches/:id/predictions', requireRole(), async (req, res) => {
  if (req.params.id !== MATCH_ID) return void res.status(404).json({ error: 'match not found' });
  const { innings, over, bucket } = req.body ?? {};
  if (![1, 2].includes(innings) || !Number.isInteger(over) || !BUCKETS.includes(bucket)) {
    return void res.status(400).json({ error: 'innings, over and bucket are required' });
  }
  const result = await predict(res.locals.user.id, innings, over, bucket);
  if (result === 'closed') return void res.status(409).json({ error: 'predictions are not open for that over' });
  if (result === 'duplicate') return void res.status(409).json({ error: 'already predicted' });
  res.status(201).json({ prediction: { innings, over, bucket } });
});

app.get('/api/matches/:id/leaderboard', async (req, res) => {
  if (req.params.id !== MATCH_ID) return void res.status(404).json({ error: 'match not found' });
  res.json({ leaderboard: await leaderboard(MATCH_ID) });
});

const chatAllowed = rateLimiter(5, 10_000);

app.post('/api/matches/:id/chat', requireRole(), async (req, res) => {
  if (req.params.id !== MATCH_ID) return void res.status(404).json({ error: 'match not found' });
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 300) return void res.status(400).json({ error: 'text must be 1 to 300 characters' });
  const user = res.locals.user;
  if (!chatAllowed(user.id)) return void res.status(429).json({ error: 'slow down: 5 messages per 10 seconds' });
  if (await isAbusive(text)) return void res.status(422).json({ error: 'message blocked by moderation' });
  const { rows } = await db.query(
    'INSERT INTO chat (match_id,user_id,text) VALUES ($1,$2,$3) RETURNING id, created_at AS "createdAt"',
    [MATCH_ID, user.id, text]);
  const message = { ...rows[0], userId: user.id, name: user.name, text };
  broadcastEvent(MATCH_ID, { type: 'chat', message });
  res.status(201).json({ message });
});

app.get('/api/matches/:id/chat', async (req, res) => {
  if (req.params.id !== MATCH_ID) return void res.status(404).json({ error: 'match not found' });
  const { rows } = await db.query(
    `SELECT c.id, c.text, c.created_at AS "createdAt", u.id AS "userId", u.name
     FROM chat c JOIN users u ON u.id=c.user_id WHERE c.match_id=$1 ORDER BY c.id DESC LIMIT 50`, [MATCH_ID]);
  res.json({ messages: rows.reverse() });
});

const askAllowed = rateLimiter(10, 60_000);

app.post('/api/matches/:id/ask', requireRole(), async (req, res) => {
  if (req.params.id !== MATCH_ID) return void res.status(404).json({ error: 'match not found' });
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!question || question.length > 200) return void res.status(400).json({ error: 'question must be 1 to 200 characters' });
  if (!askAllowed(res.locals.user.id)) return void res.status(429).json({ error: 'too many questions, wait a minute' });
  const { rows } = await db.query(
    `SELECT data FROM balls WHERE match_id=$1
     AND game_no=(SELECT MAX(game_no) FROM balls WHERE match_id=$1) ORDER BY seq`, [MATCH_ID]);
  res.json({ answer: await ask(question, rows.map(r => r.data)) });
});

app.use(express.static('web/dist'));

app.get('/api/matches/:id/summary', async (req, res) => {
  if (req.params.id !== MATCH_ID) return void res.status(404).json({ error: 'match not found' });
  const { rows } = await db.query(
    `SELECT data FROM summaries WHERE match_id=$1
     AND game_no=(SELECT MAX(game_no) FROM summaries WHERE match_id=$1) ORDER BY innings`, [MATCH_ID]);
  res.json({ summaries: rows.map(r => r.data) });
});

await initDb();
const server = createServer(app);
attachHub(server);
await startSim();
server.listen(Number(process.env.PORT ?? 3000), () => console.log('listening'));
