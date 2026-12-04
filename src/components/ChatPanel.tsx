import { useEffect, useRef, useState } from 'react';
import type { ChatMsg } from '../types';

interface Props {
  messages: ChatMsg[];
  busy: boolean;
  onSend: (text: string) => void;
  onAnalyzeChart: () => void;
  hasKey: boolean;
  onSaveKey: (key: string) => void;
  serverHasKey: boolean;
}

export default function ChatPanel({
  messages,
  busy,
  onSend,
  onAnalyzeChart,
  hasKey,
  onSaveKey,
  serverHasKey,
}: Props) {
  const [draft, setDraft] = useState('');
  const [showSettings, setShowSettings] = useState(!hasKey && !serverHasKey);
  const [keyDraft, setKeyDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  const send = () => {
    const t = draft.trim();
    if (!t || busy) return;
    setDraft('');
    onSend(t);
  };

  return (
    <aside className="chat-panel">
      <div className="panel-title">
        <span>🤖 AI Chart Analyst</span>
        <button
          className="icon-btn small"
          title="Gemini API key settings"
          onClick={() => setShowSettings((s) => !s)}
        >
          ⚙
        </button>
      </div>

      {showSettings && (
        <div className="chat-settings">
          <div className="settings-hint">
            Key source: {serverHasKey ? 'server (.env) ✅' : hasKey ? 'this browser ✅' : 'not set — paste a free key from aistudio.google.com/apikey'}
          </div>
          <div className="settings-row">
            <input
              type="password"
              placeholder="Gemini API key (stored locally)"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
            />
            <button
              className="primary-btn"
              onClick={() => {
                if (keyDraft.trim()) {
                  onSaveKey(keyDraft.trim());
                  setKeyDraft('');
                  setShowSettings(false);
                }
              }}
            >
              Save
            </button>
          </div>
        </div>
      )}

      <div className="chat-scroll" ref={scrollRef}>
        {messages.length === 0 && (
          <div className="chat-empty">
            <p>Ask anything about the current market, or hit <b>Analyze chart</b> to send the live chart + indicator snapshot to Gemini.</p>
            <div className="chat-suggestions">
              <button onClick={() => onSend('What is the current trend and key levels?')}>
                What's the trend?
              </button>
              <button onClick={() => onSend('Is this a good area to look for entries? What invalidates the setup?')}>
                Entry idea + invalidation
              </button>
              <button onClick={() => onAnalyzeChart()}>
                📸 Analyze my chart
              </button>
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`chat-msg ${m.role} ${m.error ? 'error' : ''}`}>
            {m.image && <div className="chat-img-tag">📸 chart screenshot attached</div>}
            <div className="bubble">{m.text}</div>
          </div>
        ))}
        {busy && <div className="chat-msg model"><div className="bubble typing">Analyzing<span className="dots">…</span></div></div>}
      </div>

      <div className="chat-input-row">
        <button
          className="icon-btn small"
          title="Send chart screenshot + market snapshot to Gemini"
          onClick={onAnalyzeChart}
          disabled={busy}
        >
          📸
        </button>
        <input
          placeholder="Ask the analyst…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
        />
        <button className="primary-btn" onClick={send} disabled={busy}>
          Send
        </button>
      </div>
    </aside>
  );
}
