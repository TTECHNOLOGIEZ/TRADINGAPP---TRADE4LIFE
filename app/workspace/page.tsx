'use client';
import { useEffect, useRef, useState } from 'react';
import { MARKETS } from '@/lib/markets';
import { netResult, type Trade } from '@/lib/practice';
import { read, useStored, write } from '@/lib/useStored';
import { COMMANDS, type Turn } from '@/lib/workspace';

type Artifact = { title: string; body: string };
type Message = Turn & { provider?: string };
type Thread = { id: string; title: string; messages: Message[]; artifacts: Artifact[] };

const fresh = (): Thread => ({ id: crypto.randomUUID(), title: 'New chat', messages: [], artifacts: [] });

export default function Workspace() {
  const [threads, save] = useStored<Thread>('t4l.threads', []);
  const [currentId, setCurrentId] = useState('');
  const [draft, setDraft] = useState('');
  const [symbols, setSymbols] = useState<string[]>(['BTC-USD']);
  const [journal, setJournal] = useState(false);
  const [notes, setNotes] = useState('');
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController>(null);
  const end = useRef<HTMLDivElement>(null);
  const thread = threads.find((t) => t.id === currentId) ?? threads[0];

  useEffect(() => setNotes(read('t4l.notes', '')), []);
  useEffect(() => end.current?.scrollIntoView({ block: 'nearest' }), [thread?.messages.length, busy]);

  const slash = draft.startsWith('/') && !draft.includes(' ') ? COMMANDS.filter((c) => c.cmd.startsWith(draft)) : [];

  async function send() {
    const message = draft.trim();
    if (!message || busy) return;
    const base = thread ?? fresh();
    const history = base.messages;
    const asked: Thread = { ...base, title: history.length ? base.title : message.slice(0, 40), messages: [...history, { role: 'user', text: message }] };
    save((all) => [asked, ...all.filter((t) => t.id !== asked.id)]);
    setCurrentId(asked.id);
    setDraft('');
    setError('');
    setBusy(true);
    abort.current = new AbortController();
    const trades = journal
      ? read<Trade[]>('t4l.trades', []).slice(0, 15).map((t) => `${t.symbol} ${t.side} entry ${t.entry} stop ${t.stop ?? 'none'} result ${netResult(t) ?? 'open'}: ${t.reason}`).join('\n')
      : undefined;
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-access-code': code },
        body: JSON.stringify({ message, history, symbols, notes, journal: trades }),
        signal: abort.current.signal,
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.code === 'needs-code') setNeedsCode(true);
        throw new Error(json.error);
      }
      save((all) =>
        all.map((t) =>
          t.id === asked.id
            ? { ...t, messages: [...t.messages, { role: 'assistant', text: json.reply, provider: json.provider }], artifacts: json.artifact ? [json.artifact, ...t.artifacts] : t.artifacts }
            : t,
        ),
      );
    } catch (e) {
      setDraft(message);
      if (!abort.current?.signal.aborted) setError(e instanceof Error && e.message ? e.message : 'The assistant could not answer.');
      // Take the unanswered message back out, so a retry does not repeat it.
      save((all) => all.map((t) => (t.id === asked.id ? { ...t, messages: history } : t)));
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!thread) return;
    const text = [`# ${thread.title}`, ...thread.messages.map((m) => `**${m.role === 'user' ? 'You' : 'Assistant'}:** ${m.text}`), ...thread.artifacts.map((a) => `## ${a.title}\n${a.body}`)].join('\n\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
    Object.assign(document.createElement('a'), { href: url, download: 'trade4life-chat.md' }).click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <div className="title">
        <div>
          <h1>AI Workspace</h1>
          <p className="muted">Live numbers in, plans and checklists out. Chats and notes stay in this browser.</p>
        </div>
        <div className="actions">
          <button className="ghost" onClick={download} disabled={!thread?.messages.length}>Export</button>
          <button onClick={() => { const t = fresh(); save((all) => [t, ...all]); setCurrentId(t.id); }} disabled={busy}>New chat</button>
        </div>
      </div>
      <div className="workspace">
        <aside className="panel threads" aria-label="Chats">
          <h2>Chats</h2>
          {threads.map((t) => (
            <div key={t.id} className="row">
              <button className="thread" aria-current={t.id === thread?.id ? 'true' : undefined} onClick={() => setCurrentId(t.id)}>{t.title}</button>
              <button className="link" aria-label={`Delete ${t.title}`} disabled={busy} onClick={() => save((all) => all.filter((x) => x.id !== t.id))}>×</button>
            </div>
          ))}
          {!threads.length && <p className="note">Your chats appear here.</p>}
        </aside>

        <section className="panel chat" aria-label="Conversation">
          <div className="messages" aria-live="polite">
            {!thread?.messages.length && (
              <div className="starters">
                {COMMANDS.map((c) => (
                  <button key={c.cmd} className="ghost" onClick={() => setDraft(c.text)}>
                    <strong>{c.title}</strong>
                    <small>{c.cmd}</small>
                  </button>
                ))}
              </div>
            )}
            {thread?.messages.map((m, i) => (
              <article key={i} className={m.role}>
                <p>{m.text}</p>
                {m.provider && <small className="muted">{m.provider}</small>}
              </article>
            ))}
            {busy && <p className="note">Thinking…</p>}
            <div ref={end} />
          </div>
          <div className="chips" role="group" aria-label="Context to attach, up to three markets">
            {MARKETS.map((m) => (
              <button key={m.symbol} aria-pressed={symbols.includes(m.symbol)} onClick={() => setSymbols((s) => (s.includes(m.symbol) ? s.filter((x) => x !== m.symbol) : [...s, m.symbol].slice(-3)))}>
                {m.symbol}
              </button>
            ))}
            <button aria-pressed={journal} onClick={() => setJournal(!journal)}>My journal</button>
          </div>
          {slash.length > 0 && (
            <ul className="slash">
              {slash.map((c) => (
                <li key={c.cmd}><button className="ghost" onClick={() => setDraft(c.text)}>{c.cmd} · {c.title}</button></li>
              ))}
            </ul>
          )}
          {needsCode && <input type="password" placeholder="Access code" aria-label="Access code" value={code} onChange={(e) => setCode(e.target.value)} />}
          {error && <p className="alert">{error}</p>}
          <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <textarea
              rows={2}
              maxLength={2000}
              value={draft}
              aria-label="Message"
              placeholder="Ask about a setup, or type / for commands"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (slash[0]) setDraft(slash[0].text);
                  else send();
                }
              }}
            />
            {busy ? <button type="button" className="ghost" onClick={() => abort.current?.abort()}>Stop</button> : <button>Send</button>}
          </form>
        </section>

        <aside className="panel canvas" aria-label="Canvas">
          <h2>Canvas</h2>
          {thread?.artifacts.map((a, i) => (
            <details key={i} open={i === 0}>
              <summary>{a.title}</summary>
              <pre>{a.body}</pre>
              <button className="link" onClick={() => navigator.clipboard.writeText(a.body)}>Copy</button>
            </details>
          ))}
          {!thread?.artifacts.length && <p className="note">Plans and checklists the assistant writes are kept here.</p>}
          <label>
            Your rules and notes (sent with each message)
            <textarea rows={6} maxLength={2000} value={notes} onChange={(e) => { setNotes(e.target.value); write('t4l.notes', e.target.value); }} />
          </label>
        </aside>
      </div>
    </>
  );
}
