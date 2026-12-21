import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const base = process.env.BASE_URL ?? 'http://localhost:3000';
const api = async (path, body, token) => {
  const res = await fetch(`${base}/api${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};
const account = { email: `t${Date.now()}@test.com`, password: 'secret123', name: 'Contract' };
let token;

test('health', async () => assert.deepEqual((await api('/health')).body, { status: 'ok' }));

test('signup and login', async () => {
  assert.ok((await api('/auth/signup', account)).body.token);
  const login = await api('/auth/login', account);
  assert.equal(login.body.user.role, 'fan');
  token = login.body.token;
});

test('roles are enforced on the server', async () => {
  assert.equal((await api('/matches/demo/simulate', {})).status, 401);
  assert.equal((await api('/matches/demo/simulate', {}, token)).status, 403);
});

test('websocket replays missed balls in order', async () => {
  const since = (await api('/matches')).body.matches[0].since;
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws?matchId=demo&since=${since}`);
  const seqs = [];
  ws.on('message', d => { const m = JSON.parse(d); if (m.type === 'ball') seqs.push(m.seq); });
  await new Promise(r => setTimeout(r, 6000));
  ws.close();
  assert.ok(seqs.length > 1);
  seqs.forEach((s, i) => assert.equal(s, since + 1 + i));
});

test('one prediction per over', async () => {
  const { since } = (await api('/matches')).body.matches[0];
  const last = (await api(`/matches/demo/balls?since=${since}`)).body.balls.at(-1);
  const pick = { innings: last.innings, over: last.over + 1, bucket: '6-10' };
  assert.equal((await api('/matches/demo/predictions', pick, token)).status, 201);
  assert.equal((await api('/matches/demo/predictions', pick, token)).status, 409);
  assert.ok(Array.isArray((await api('/matches/demo/leaderboard')).body.leaderboard));
});

test('ask returns an answer', async () => {
  const res = await api('/matches/demo/ask', { question: 'What is the score?' }, token);
  assert.equal(typeof res.body.answer, 'string');
});

test('chat blocks abuse and limits to 5 per 10 seconds', async () => {
  const say = text => api('/matches/demo/chat', { text }, token);
  assert.equal((await say('fuck off')).status, 422);
  const rest = await Promise.all([1, 2, 3, 4].map(() => say('Great shot')));
  assert.ok(rest.every(r => r.status === 201));
  assert.equal((await say('Great shot')).status, 429);
});
