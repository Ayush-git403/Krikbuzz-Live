// sliding window: at most `max` calls per `ms` for each key
export function rateLimiter(max: number, ms: number) {
  const hits = new Map<number, number[]>();
  return (key: number, now = Date.now()) => {
    const recent = (hits.get(key) ?? []).filter(t => now - t < ms);
    const ok = recent.length < max;
    if (ok) recent.push(now);
    hits.set(key, recent);
    return ok;
  };
}
