import { useEffect, useState } from 'react';
import type { Ball } from '../../src/score';
import { api } from './api';

export type Message = { id: number; name: string; text: string };
export type Summary = { gameNo: number; innings: number; summary: string; highlights: string[] };
export type Result = { gameNo: number; winner: 'Lions' | 'Hawks' | 'Tie'; margin: string; lions: string; hawks: string };
export type Rank = { userId: number; name: string; points: number; rank: number };

export function useLive() {
  const [balls, setBalls] = useState<Ball[]>(() => {
    try { return JSON.parse(localStorage.getItem('balls') ?? '[]'); } catch { return []; }
  });
  // keep the current game on the device so the scorecard still shows offline
  useEffect(() => {
    try { localStorage.setItem('balls', JSON.stringify(balls)); } catch { /* storage full or blocked */ }
  }, [balls]);
  const [chat, setChat] = useState<Message[]>([]);
  const [ranks, setRanks] = useState<Rank[]>([]);
  const [summaries, setSummaries] = useState<Summary[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [status, setStatus] = useState('Connecting…');

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), 9000);
    return () => clearTimeout(timer);
  }, [result]);

  useEffect(() => {
    let ws: WebSocket, timer: number, stopped = false, last: number | null = null;
    const addChat = (list: Message[]) => setChat(old =>
      [...new Map([...old, ...list].map(m => [m.id, m])).values()].sort((a, b) => a.id - b.id).slice(-50));

    async function connect() {
      try {
        // first visit: replay only the current game
        if (last === null) last = (await api('/matches')).matches[0].since as number;
        if (stopped) return;
        const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
        ws = new WebSocket(`${scheme}://${location.host}/ws?matchId=demo&since=${last}`);
        ws.onopen = () => {
          setStatus('Live');
          api('/matches/demo/chat').then(d => addChat(d.messages)).catch(() => {});
          api('/matches/demo/summary').then(d => setSummaries(d.summaries)).catch(() => {});
          api('/matches/demo/leaderboard').then(d => setRanks(d.leaderboard)).catch(() => {});
        };
        ws.onmessage = e => {
          const m = JSON.parse(e.data);
          if (m.type === 'ball') {
            last = m.seq;
            setBalls(old => [...old.filter(b => b.gameNo === m.gameNo && b.seq !== m.seq), m]);
          } else if (m.type === 'chat') addChat([m.message]);
          else if (m.type === 'summary') setSummaries(old => [...old.filter(s => s.gameNo !== m.summary.gameNo || s.innings !== m.summary.innings), m.summary]);
          else if (m.type === 'result') setResult(m);
          else if (m.type === 'leaderboard') setRanks(m.leaderboard);
        };
        ws.onclose = retry;
      } catch { retry(); }
    }
    function retry() {
      if (stopped) return;
      setStatus('Reconnecting, showing the last saved score');
      timer = window.setTimeout(connect, 1500);
    }
    connect();
    return () => { stopped = true; clearTimeout(timer); ws?.close(); };
  }, []);

  return { balls, chat, ranks, summaries, status, result, dismiss: () => setResult(null) };
}
