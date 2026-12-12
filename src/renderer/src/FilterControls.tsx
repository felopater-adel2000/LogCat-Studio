import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useLens } from './store';
export function FilterControls() {
  const filters = useLens(s => s.filters); const menu = useRef<HTMLDetailsElement>(null);
  const [exact, setExact] = useState(''); const methods = filters.method ? filters.method.split(',') : [];
  useEffect(() => { setExact(/^\d{3}$/.test(filters.status) ? filters.status : ''); }, [filters.status]);
  useEffect(() => { const close = (e: MouseEvent) => { if (menu.current && !menu.current.contains(e.target as Node)) menu.current.open = false; }; document.addEventListener('click', close); return () => document.removeEventListener('click', close); }, []);
  return <>
    <details className="method-filter" ref={menu}><summary aria-label="Choose HTTP methods">{methods.length === 0 ? 'All methods' : methods.length === 1 ? methods[0] : `${methods.length} methods`}<ChevronDown size={13} /></summary><div className="method-menu"><button onClick={() => useLens.getState().setFilters({ method: '' })}>All methods</button>{['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'CONNECT', 'TRACE'].map(method => <label key={method}><input type="checkbox" checked={methods.includes(method)} onChange={e => useLens.getState().setFilters({ method: (e.target.checked ? [...methods, method] : methods.filter(m => m !== method)).join(',') })} />{method}</label>)}</div></details>
    <select aria-label="Status code" value={filters.status} onChange={e => useLens.getState().setFilters({ status: e.target.value })}><option value="">All statuses</option>{['2xx', '3xx', '4xx', '5xx'].map(v => <option key={v}>{v}</option>)}{/^\d{3}$/.test(filters.status) && <option value={filters.status}>{filters.status}</option>}</select>
    <input className="exact-status" aria-label="Exact HTTP status" title="Exact HTTP status, 100–599" inputMode="numeric" maxLength={3} placeholder="Code…" value={exact} aria-invalid={exact.length === 3 && !/^[1-5]\d{2}$/.test(exact)} onChange={e => { const value = e.target.value.replace(/\D/g, ''); setExact(value); if (!value || /^[1-5]\d{2}$/.test(value)) useLens.getState().setFilters({ status: value }); }} />
  </>;
}
