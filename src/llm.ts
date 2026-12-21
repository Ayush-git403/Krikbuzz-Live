export async function llm(system: string, user: string, timeoutMs = 4000, maxTokens = 400): Promise<string> {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL ?? 'openai/gpt-oss-20b',
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      reasoning_effort: 'low', max_completion_tokens: maxTokens, temperature: 0,
    }),
  });
  if (!res.ok) throw new Error(`LLM ${res.status}: ${await res.text()}`);
  const data = await res.json() as any;
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('LLM returned no text');
  return text;
}
