import { useState, type FormEvent } from 'react';
import { scorecard, BUCKETS, isLegal, type Ball } from '../../src/score';
import { api } from './api';
import { useLive, type Summary, type Result } from './useLive';
import Fireworks from './Fireworks';
import './celebrate.css';

const TABS = ['Feed', 'Predict', 'Chat', 'Ask', 'Ranks'] as const;

export default function App() {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') ?? 'null'));
  const [authOpen, setAuthOpen] = useState(false);
  const logout = () => { localStorage.removeItem('token'); localStorage.removeItem('user'); setUser(null); };
  return (
    <>
      {authOpen && <Auth onDone={u => { setUser(u); setAuthOpen(false); }} onCancel={() => setAuthOpen(false)} />}
      {/* stays mounted while the login screen is open, so the live feed and the chosen tab are kept */}
      <div hidden={authOpen}><Match user={user} onLogin={() => setAuthOpen(true)} onLogout={logout} /></div>
    </>
  );
}

function LoginPrompt({ why, onLogin }: { why: string; onLogin: () => void }) {
  return (
    <div className="stack">
      <p>Log in or sign up to {why}. You can keep watching the match without an account.</p>
      <button onClick={onLogin}>Log in or sign up</button>
    </div>
  );
}

function Celebration({ result, onClose }: { result: Result; onClose: () => void }) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tie = result.winner === 'Tie';
  return (
    <div className="celebrate" role="alertdialog" aria-label="Match result" onClick={onClose}>
      {!calm && <Fireworks />}
      <div className="result">
        <div className="trophy" aria-hidden="true">{tie ? '🤝' : '🏆'}</div>
        <h2>{tie ? 'Match tied' : `${result.winner} win!`}</h2>
        <p>{result.margin}</p>
        <p>Lions {result.lions} · Hawks {result.hawks}</p>
        <button autoFocus onClick={onClose}>Continue</button>
      </div>
    </div>
  );
}

function BallBadge({ b }: { b: Ball }) {
  const label = b.wicket ? 'W' : b.extra ?? String(b.batRuns);
  return <span className={`badge b${label}`}>{label}</span>;
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  async function run(task: () => Promise<string | void>) {
    setBusy(true); setNote('');
    try { setNote((await task()) ?? ''); } catch (e) { setNote((e as Error).message); }
    setBusy(false);
  }
  return { busy, note, run };
}

function Auth({ onDone, onCancel }: { onDone: (u: object) => void; onCancel: () => void }) {
  const [signup, setSignup] = useState(false);
  const { busy, note, run } = useAction();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      const { token, user } = await api(`/auth/${signup ? 'signup' : 'login'}`, body);
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      onDone(user);
    });
  }
  return (
    <main>
      <h1>Krikbuzz Live</h1>
      <form onSubmit={submit} className="stack">
        {signup && <label>Name<input name="name" required /></label>}
        <label>Email<input name="email" type="email" required /></label>
        <label>Password<input name="password" type="password" minLength={6} required /></label>
        <button disabled={busy}>{busy ? 'Please wait…' : signup ? 'Sign up' : 'Log in'}</button>
        <p role="alert">{note}</p>
      </form>
      <button className="link" onClick={() => setSignup(!signup)}>{signup ? 'I have an account' : 'Create an account'}</button>
      <button className="link" onClick={onCancel}>Continue as guest</button>
    </main>
  );
}

function Match({ user, onLogin, onLogout }: { user: object | null; onLogin: () => void; onLogout: () => void }) {
  const { balls, chat, ranks, summaries, status, result, dismiss } = useLive();
  const [tab, setTab] = useState<typeof TABS[number]>('Feed');
  const card = scorecard(balls);
  const now = card.at(-1);
  return (
    <>
      {result && <Celebration result={result} onClose={dismiss} />}
      <div className="top">
      <header aria-live="polite">
        <div className="row">
          <small><span className={status === 'Live' ? 'dot on' : 'dot'} />Lions vs Hawks · {status}</small>
          {user ? <button className="link" onClick={onLogout}>Log out</button> : <button className="link" onClick={onLogin}>Log in</button>}
        </div>
        {now ? <h1>{now.innings === 1 ? 'Lions' : 'Hawks'} {now.runs}/{now.wickets} <span>({now.overs})</span></h1> : <h1>Waiting for play…</h1>}
        {now && <small>Run rate {now.runRate}{card.length > 1 && ` · Target ${card[0].runs + 1}`}</small>}
        <div className="over">
          <small>This over</small>
          {balls.filter(b => b.innings === balls.at(-1)?.innings && b.over === balls.at(-1)?.over)
            .map(b => <BallBadge key={b.seq} b={b} />)}
        </div>
      </header>
      <nav>{TABS.map(t => <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}>{t}</button>)}</nav>
      </div>
      <main>
        {tab === 'Feed' && <Feed balls={balls} summaries={summaries.filter(s => s.gameNo === balls.at(-1)?.gameNo)} />}
        {tab === 'Predict' && (user ? <Predict balls={balls} /> : <LoginPrompt why="make predictions" onLogin={onLogin} />)}
        {tab === 'Chat' && <>
          {!chat.length && <p>No messages yet. Say something!</p>}
          <ul>{chat.map(m => <li key={m.id}><b>{m.name}</b> {m.text}</li>)}</ul>
          {user ? <Send label="Message" path="chat" field="text" /> : <LoginPrompt why="join the chat" onLogin={onLogin} />}
        </>}
        {tab === 'Ask' && (user ? <Send label="Ask the match" path="ask" field="question" /> : <LoginPrompt why="ask the match" onLogin={onLogin} />)}
        {tab === 'Ranks' && (ranks.length
          ? <ol>{ranks.map(r => <li key={r.userId}>{r.rank}. {r.name} <b>{r.points}</b></li>)}</ol>
          : <p>No points yet. Make a prediction.</p>)}
      </main>
    </>
  );
}

function Feed({ balls, summaries }: { balls: Ball[]; summaries: Summary[] }) {
  if (!balls.length) return <p>Loading balls…</p>;
  return (<>
    {summaries.map(s => (
      <section className="summary" key={s.innings}>
        <h2>Innings {s.innings} summary</h2>
        <p>{s.summary}</p>
        <ul>{s.highlights.map(h => <li key={h}>{h}</li>)}</ul>
      </section>
    ))}
    <ul className="feed">{[...balls].reverse().map(b => (
      <li key={b.seq}>
        <BallBadge b={b} />
        <div><small>Over {b.over - 1}.{b.ball} · {b.batter}</small><p>{b.commentary}</p></div>
      </li>
    ))}</ul>
  </>);
}

function Predict({ balls }: { balls: Ball[] }) {
  const { busy, note, run } = useAction();
  const last = balls.at(-1);
  const inns = balls.filter(b => b.innings === last?.innings);
  const ended = last?.innings === 1 &&
    (inns.filter(isLegal).length === 120 || inns.filter(b => b.wicket).length === 10);
  const innings = ended ? 2 : last?.innings ?? 1;
  const over = ended ? 1 : (last?.over ?? 0) + 1;
  if (over > 20) return <p>No more overs to predict in this innings.</p>;
  return (
    <div className="stack">
      <h2>Runs in over {over}?</h2>
      {BUCKETS.map(bucket => (
        <button key={bucket} disabled={busy} onClick={() => run(async () => {
          await api('/matches/demo/predictions', { innings, over, bucket });
          return `Saved ${bucket} for over ${over}`;
        })}>{bucket}</button>
      ))}
      <p role="status">{note}</p>
    </div>
  );
}

function Send({ label, path, field }: { label: string; path: 'chat' | 'ask'; field: string }) {
  const { busy, note, run } = useAction();
  const [text, setText] = useState('');
  return (
    <form className="stack" onSubmit={e => {
      e.preventDefault();
      run(async () => {
        const data = await api(`/matches/demo/${path}`, { [field]: text });
        setText('');
        return data.answer;
      });
    }}>
      <label>{label}<input value={text} onChange={e => setText(e.target.value)} maxLength={200} required /></label>
      <button disabled={busy}>{busy ? 'Sending…' : 'Send'}</button>
      <p role="status">{note}</p>
    </form>
  );
}
