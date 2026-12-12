import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Check, ChevronDown, Clock3, Copy, FileJson2, Info, X } from 'lucide-react';
import type { Body, Header, Transaction } from '../../shared/model';
import { useLens } from './store';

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
  return <details className="inspector-section" open><summary><span><ChevronDown size={14} /> Body <span className="count">{body.capturedBytes ? `${(body.capturedBytes / 1024).toFixed(1)} KB` : '—'}</span></span><FileJson2 size={14} /></summary>
    {body.state === 'unknown' ? <div className="body-placeholder">Body not captured. Enable body logging in the Android app.</div> : body.state === 'omitted' ? <div className="body-placeholder">Body omitted by the logger.<small>{body.omissionReason}</small></div> : body.state === 'empty' ? <div className="body-placeholder">Empty body</div> : <>
      <div className="body-toolbar"><div className="segmented"><button className={pretty ? 'active' : ''} onClick={() => setPretty(true)}>Pretty</button><button className={!pretty ? 'active' : ''} onClick={() => setPretty(false)}>Raw</button></div><span>{pretty && formatted.json ? 'JSON' : 'TEXT'}{body.state === 'truncated' ? ' · TRUNCATED' : ''}</span><CopyButton text={pretty ? formatted.text : body.raw} label="Copy body" /></div>
      {formatted.note && pretty && <p className="inline-note">{formatted.note}</p>}
      <JsonText text={pretty ? formatted.text : body.raw} json={pretty && formatted.json} />
    </>}
  </details>;
}
function Headers({ headers }: { headers: Header[] }) {
  return <details className="inspector-section" open><summary><span><ChevronDown size={14} /> Headers <span className="count">{headers.length}</span></span>{headers.length > 0 && <CopyButton text={headers.map(h => `${h.name}: ${h.value}`).join('\n')} label="Copy headers" />}</summary>
    {headers.length ? <div className="headers-table">{headers.map((h, i) => <div key={i}><span>{h.name}</span><span>{h.value}</span></div>)}</div> : <div className="body-placeholder">No headers captured</div>}
  </details>;
}
export function Inspector() {
  const id = useLens(s => s.selected); const generation = useLens(s => s.generation); const revision = useLens(s => s.rows.find(r => r.id === s.selected)?.revision);
  const [transaction, setTransaction] = useState<Transaction | null>(null); const [error, setError] = useState(''); const [tab, setTab] = useState<'request' | 'response'>('response');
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
  const t = transaction; const msg = t?.[tab];
  return <aside className="inspector has-selection" aria-label="Request inspector">
    <div className="inspector-heading"><span>REQUEST DETAILS</span><button className="icon-button" aria-label="Close inspector" onClick={() => useLens.getState().select(null)}><X size={17} /></button></div>
    {error ? <div className="inspector-message">{error}</div> : !t ? <div className="inspector-message">Loading request…</div> : <>
      <div className="request-overview"><div className="request-overview-line"><span className={`method ${t.method?.toLowerCase()}`}>{t.method ?? '—'}</span><span className={`status ${t.response && t.response.statusCode >= 400 ? 'bad' : 'good'}`}>{t.response ? `${t.response.statusCode} ${t.response.statusText ?? ''}` : t.outcome === 'transport-failed' ? 'Failed' : 'Pending'}</span></div>
        <div className="full-url">{t.url ?? t.responseUrl ?? 'URL not captured'}<CopyButton text={t.url ?? t.responseUrl ?? ''} label="Copy URL" /></div>
        <div className="request-facts"><span><Clock3 size={13} />{t.timing?.totalMs !== undefined ? `${t.timing.totalMs} ms total` : t.timing?.headersMs !== undefined ? `${t.timing.headersMs} ms to headers` : 'Duration not logged'}</span><span>{t.source.format === 'okhttp' ? 'OkHttp format' : 'Ktor format'}</span></div>
      </div>
      <div className="inspector-tabs" role="tablist" aria-label="HTTP message"><button role="tab" aria-selected={tab === 'request'} onClick={() => setTab('request')} className={tab === 'request' ? 'active' : ''}><ArrowUpRight size={14} />Request</button><button role="tab" aria-selected={tab === 'response'} onClick={() => setTab('response')} className={tab === 'response' ? 'active' : ''}><ArrowDownLeft size={14} />Response {t.response && <span className="tab-dot" />}</button></div>
      <div className="inspector-scroll" role="tabpanel">
        {t.failure && <div className="warning">{t.failure}</div>}
        {t.warnings.map(w => <div className="warning" key={w}>{w}</div>)}
        {msg ? <><Headers headers={msg.headers} /><BodyViewer key={`${id}-${tab}`} body={msg.body} /></> : <div className="body-placeholder">{tab === 'request' ? 'Request was not observed in this capture.' : 'Response has not been observed.'}</div>}
        <details className="provenance"><summary><Info size={13} />{t.correlation.confidence === 'heuristic' ? 'Inferred request match' : t.correlation.confidence === 'ambiguous' ? 'Ambiguous request match' : 'Unmatched capture'}<ChevronDown size={13} /></summary><p>{t.correlation.reason}</p><dl><dt>Device time</dt><dd>{t.timestamp.rawDevice}</dd><dt>Process / thread</dt><dd>{t.source.pid} / {t.source.requestTid ?? t.source.responseTid ?? '—'}</dd><dt>Logger tag</dt><dd>{t.source.tag}</dd><dt>Capture</dt><dd>{t.capture}</dd></dl></details>
      </div>
    </>}
  </aside>;
}
