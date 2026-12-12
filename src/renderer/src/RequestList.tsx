import { useEffect, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ChevronRight, Radio, SearchX } from 'lucide-react';
import { useLens } from './store';
export function RequestList({ follow, onDemo, busy }: { follow: boolean; onDemo: () => void; busy: boolean }) {
  const rows = useLens(s => s.rows); const selected = useLens(s => s.selected); const filters = useLens(s => s.filters); const state = useLens(s => s.state);
  const parent = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({ count: rows.length, getScrollElement: () => parent.current, estimateSize: () => 64, overscan: 8, getItemKey: index => rows[index].id });
  useEffect(() => { if (follow && parent.current) parent.current.scrollTop = 0; }, [rows[0]?.id, follow]);
  const filtered = Object.values(filters).some(Boolean);
  function keyboard(event: React.KeyboardEvent) {
    if (!rows.length) return;
    const index = rows.findIndex(r => r.id === selected);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); const next = Math.max(0, Math.min(rows.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
      virtualizer.scrollToIndex(next); useLens.getState().select(rows[next].id);
    } else if (event.key === 'Enter' && !selected) useLens.getState().select(rows[0].id);
    else if (event.key === 'Escape') useLens.getState().select(null);
  }
  return <section className="request-pane" aria-label="HTTP requests"><div className="list-columns"><span>METHOD / REQUEST</span><span>STATUS</span><span>TIME</span><span /></div>
    <div className="request-scroll" ref={parent} role="listbox" aria-label="Captured requests" tabIndex={0} aria-activedescendant={selected && virtualizer.getVirtualItems().some(v => rows[v.index].id === selected) ? `row-${selected}` : undefined} onKeyDown={keyboard}>
      {!rows.length ? <div className="list-empty"><div className="empty-icon">{filtered ? <SearchX size={25} /> : <Radio size={25} />}</div><h2>{filtered ? 'No matching requests' : state.phase === 'capturing' ? 'Listening for HTTP traffic' : 'Your traffic, without the noise.'}</h2><p>{filtered ? 'Try another search or reset your filters.' : state.phase === 'capturing' ? 'Make a request in your Android app. HTTP logging must be enabled.' : 'Connect an Android device to inspect requests in real time, or explore a sample capture.'}</p>{filtered ? <button className="button secondary" onClick={() => useLens.getState().setFilters({ search: '', method: '', status: '', format: '', quality: '' })}>Reset filters</button> : <button className="button secondary" onClick={onDemo} disabled={busy || state.phase === 'capturing'}>Explore demo capture <ChevronRight size={15} /></button>}<span className="empty-support">OKHTTP · RETROFIT · KTOR CLIENT</span></div> :
        <div style={{ height: virtualizer.getTotalSize(), width: '100%', position: 'relative' }}>{virtualizer.getVirtualItems().map(item => {
          const r = rows[item.index]; let path = r.url ?? 'URL not captured', host = '';
          try { const u = new URL(path); path = u.pathname + u.search; host = u.host; } catch {}
          const bad = (r.status ?? 0) >= 400 || r.outcome === 'transport-failed';
          return <div id={`row-${r.id}`} key={r.id} role="option" aria-selected={selected === r.id} aria-label={`${r.method ?? 'Unknown method'} ${r.url ?? ''} ${r.status ?? r.outcome}`} className={`request-row ${selected === r.id ? 'selected' : ''}`} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: item.size, transform: `translateY(${item.start}px)` }} onClick={() => useLens.getState().select(selected === r.id ? null : r.id)}>
            <div className="row-route"><span className={`method ${r.method?.toLowerCase()}`}>{r.method ?? '—'}</span><div><div className="path" title={r.url}>{path}</div><div className="row-sub"><span>{host}</span><span>{r.timestamp.split(' ')[1]?.slice(0, 8)}</span>{(r.quality === 'ambiguous' || r.capture === 'incomplete') && <span className="quality-dot" title={r.quality === 'ambiguous' ? 'Ambiguous match' : 'Incomplete capture'}>!</span>}</div></div></div>
            <span className={`status ${bad ? 'bad' : r.status ? 'good' : 'muted'}`}>{r.status ?? (r.outcome === 'transport-failed' ? 'ERR' : '…')}</span><span className="duration">{r.duration !== undefined ? <>{r.duration}<small> ms</small></> : '—'}</span><ChevronRight size={14} className="row-arrow" />
          </div>;
        })}</div>}
    </div>
  </section>;
}
