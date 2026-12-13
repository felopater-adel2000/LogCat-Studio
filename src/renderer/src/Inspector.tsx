import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownLeft, Check, ChevronDown, Clock3, Copy, Info, X } from 'lucide-react';
import type { Body, Header, Transaction } from '../../shared/model';
import { useLens } from './store';

const tabs = [
  { label: 'Request Header', side: 'request', field: 'headers' },
  { label: 'Request Body', side: 'request', field: 'body' },
  { label: 'Response Header', side: 'response', field: 'headers' },
  { label: 'Response Body', side: 'response', field: 'body' }
] as const;

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [state, setState] = useState(''); const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return <button className="icon-button copy-button" title={state || label} aria-label={state || label} onClick={async () => {
    try { await window.lens.copyText(text); setState('Copied'); } catch { setState('Copy unavailable'); }
    clearTimeout(timer.current); timer.current = setTimeout(() => setState(''), 2000);
  }}>{state === 'Copied' ? <Check size={14} /> : <Copy size={14} />}</button>;
}
function JsonText({ text, json }: { text: string; json: boolean }) {
  const tokens = useMemo(() => {
    if (!json || text.length > 64000) return text;
    const re = /("(?:\\.|[^"\\])*"\s*:?)|\b(true|false|null)\b|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)/g;
    const parts: React.ReactNode[] = []; let start = 0; let match;
    while ((match = re.exec(text))) { parts.push(text.slice(start, match.index)); const value = match[0]; parts.push(<span key={match.index} className={match[1] ? value.endsWith(':') ? 'json-key' : 'json-string' : match[2] ? 'json-literal' : 'json-number'}>{value}</span>); start = re.lastIndex; }
    parts.push(text.slice(start)); return parts;
  }, [text, json]);
  return <pre className="body-code"><code>{tokens}</code></pre>;
}
export function BodyViewer({ body }: { body: Body }) {
  const [pretty, setPretty] = useState(true); const [formatted, setFormatted] = useState<{ text: string; json: boolean; note?: string }>({ text: body.raw, json: false });
  useEffect(() => {
    setFormatted({ text: body.raw, json: false });
    if (!body.raw) return;
    const worker = new Worker(new URL('./format.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = event => setFormatted(event.data); worker.postMessage({ id: 1, raw: body.raw });
    return () => worker.terminate();
  }, [body.raw]);
  if (body.state === 'unknown') return <div className="body-placeholder">Body not captured. Enable body logging in the Android app.</div>;
  if (body.state === 'omitted') return <div className="body-placeholder">Body omitted by the logger.<small>{body.omissionReason}</small></div>;
  if (body.state === 'empty') return <div className="body-placeholder">Empty body</div>;
  const text = pretty ? formatted.text : body.raw;
  return <>
    <div className="body-toolbar">
      <div className="segmented">
        <button aria-pressed={pretty} className={pretty ? 'active' : ''} onClick={() => setPretty(true)}>Pretty</button>
        <button aria-pressed={!pretty} className={!pretty ? 'active' : ''} onClick={() => setPretty(false)}>Raw</button>
      </div>
      <span>{pretty && formatted.json ? 'JSON' : 'TEXT'} · {(body.capturedBytes / 1024).toFixed(1)} KB{body.state === 'truncated' ? ' · TRUNCATED' : ''}</span>
      <CopyButton text={text} label="Copy body" />
    </div>
    {formatted.note && pretty && <p className="inline-note">{formatted.note}</p>}
    <JsonText text={text} json={pretty && formatted.json} />
  </>;
}
function Headers({ headers }: { headers: Header[] }) {
  if (!headers.length) return <div className="body-placeholder">No headers captured</div>;
  return <>
    <div className="headers-toolbar">
      <span>{headers.length} {headers.length === 1 ? 'header' : 'headers'}</span>
      <CopyButton text={headers.map(h => `${h.name}: ${h.value}`).join('\n')} label="Copy headers" />
    </div>
    <div className="headers-table">{headers.map((h, i) => <div key={i}><span>{h.name}</span><span>{h.value}</span></div>)}</div>
  </>;
}
export function Inspector() {
  const id = useLens(s => s.selected); const generation = useLens(s => s.generation); const revision = useLens(s => s.rows.find(r => r.id === s.selected)?.revision);
  const [transaction, setTransaction] = useState<Transaction | null>(null); const [error, setError] = useState('');
  const [activeIndex, setActiveIndex] = useState(tabs.length - 1);
  function navigateTabs(event: React.KeyboardEvent<HTMLDivElement>) {
    let next: number;
    switch (event.key) {
      case 'ArrowRight': next = (activeIndex + 1) % tabs.length; break;
      case 'ArrowLeft': next = (activeIndex + tabs.length - 1) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setActiveIndex(next);
    event.currentTarget.querySelectorAll('button')[next].focus();
  }
  useEffect(() => {
    let canceled = false; setError(''); setTransaction(null);
    if (!id) return;
    void (async () => {
      let text = '', rev: number | undefined; let attempts = 0;
      while (!canceled) {
        const part = await window.lens.detail(id, text.length, generation, rev);
        if (canceled) return;
        if (part.missing) { setError('This request is no longer retained. Select another request.'); return; }
        if (part.changed) { text = ''; rev = undefined; if (++attempts > 2) { setError('This request is updating. Select it again in a moment.'); return; } continue; }
        text += part.chunk; rev = part.revision;
        if (text.length > 4 * 1024 * 1024) throw Error('Request detail exceeds the display limit.');
        if (part.done) { setTransaction(JSON.parse(text) as Transaction); return; }
      }
    })().catch(e => { if (!canceled) setError(e.message); });
    return () => { canceled = true; };
  }, [id, generation, revision]);
  if (!id) return <aside className="inspector inspector-empty"><div className="empty-icon"><ArrowDownLeft size={24} /></div><h3>A closer look</h3><p>Select a request to explore its headers,<br />payload, and response.</p><span className="key-hint">↑ ↓ to navigate <span>↵ to inspect</span></span></aside>;
  const t = transaction;
  const { side, field } = tabs[activeIndex];
  const msg = t?.[side];
  return <aside className="inspector has-selection" aria-label="Request inspector">
    <div className="inspector-heading"><span>REQUEST DETAILS</span><button className="icon-button" aria-label="Close inspector" onClick={() => useLens.getState().select(null)}><X size={17} /></button></div>
    {error ? <div className="inspector-message">{error}</div> : !t ? <div className="inspector-message">Loading request…</div> : <>
      <div className="request-overview"><div className="request-overview-line"><span className={`method ${t.method?.toLowerCase()}`}>{t.method ?? '—'}</span><span className={`status ${t.response && t.response.statusCode >= 400 ? 'bad' : 'good'}`}>{t.response ? `${t.response.statusCode} ${t.response.statusText ?? ''}` : t.outcome === 'transport-failed' ? 'Failed' : 'Pending'}</span></div>
        <div className="full-url">{t.url ?? t.responseUrl ?? 'URL not captured'}<CopyButton text={t.url ?? t.responseUrl ?? ''} label="Copy URL" /></div>
        <div className="request-facts"><span><Clock3 size={13} />{t.timing?.totalMs !== undefined ? `${t.timing.totalMs} ms total` : t.timing?.headersMs !== undefined ? `${t.timing.headersMs} ms to headers` : 'Duration not logged'}</span><span>{t.source.format === 'okhttp' ? 'OkHttp format' : 'Ktor format'}</span></div>
      </div>
      <div className="inspector-tabs" role="tablist" aria-label="HTTP message" onKeyDown={navigateTabs}>
        {tabs.map(({ label }, index) => (
          <button key={label} id={`message-tab-${index}`} role="tab" aria-controls="message-panel"
            aria-selected={activeIndex === index} tabIndex={activeIndex === index ? 0 : -1}
            onClick={() => setActiveIndex(index)}>
            {label}
          </button>
        ))}
      </div>
      <div key={`${id}-${activeIndex}`} className="inspector-scroll" id="message-panel" role="tabpanel"
        aria-labelledby={`message-tab-${activeIndex}`} tabIndex={0}>
        {t.failure && <div className="warning">{t.failure}</div>}
        {t.warnings.map(w => <div className="warning" key={w}>{w}</div>)}
        {!msg ? <div className="body-placeholder">{side === 'request' ? 'Request was not observed in this capture.' : 'Response has not been observed.'}</div>
          : field === 'headers' ? <Headers headers={msg.headers} /> : <BodyViewer body={msg.body} />}
        <details className="provenance"><summary><Info size={13} />{t.correlation.confidence === 'heuristic' ? 'Inferred request match' : t.correlation.confidence === 'ambiguous' ? 'Ambiguous request match' : 'Unmatched capture'}<ChevronDown size={13} /></summary><p>{t.correlation.reason}</p><dl><dt>Device time</dt><dd>{t.timestamp.rawDevice}</dd><dt>Process / thread</dt><dd>{t.source.pid} / {t.source.requestTid ?? t.source.responseTid ?? '—'}</dd><dt>Logger tag</dt><dd>{t.source.tag}</dd><dt>Capture</dt><dd>{t.capture}</dd></dl></details>
      </div>
    </>}
  </aside>;
}
