import { useEffect, useRef, useState } from 'react';
import { Activity, ArrowDownToLine, BookOpen, Braces, Cable, Check, ChevronDown, CircleAlert, Command, Filter, FlaskConical, Layers, Play, Radio, RefreshCw, Search, Settings2, ShieldCheck, Smartphone, Square, Terminal, Trash2, X } from 'lucide-react';
import { useLens } from './store';
import { Inspector } from './Inspector';
import { RequestList } from './RequestList';
import { InspectionWorkspace } from './InspectionWorkspace';
import { FilterControls } from './FilterControls';
import { defaultFilters, type Device, type Settings } from '../../shared/model';
export function App() {
  const state = useLens(s => s.state); const filters = useLens(s => s.filters); const count = useLens(s => s.rows.length); const selected = useLens(s => s.selected);
  const [devices, setDevices] = useState<Device[]>([]); const [serial, setSerial] = useState(''); const [settings, setSettings] = useState<Settings>({ adbPath: '' });
  const [connectionError, setConnectionError] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [refreshing, setRefreshing] = useState(false);
  const [pid, setPid] = useState(''); const [tags, setTags] = useState(''); const [follow, setFollow] = useState(true); const [help, setHelp] = useState(false);
  const connection = useRef<HTMLDialogElement>(null); const helpDialog = useRef<HTMLDialogElement>(null); const search = useRef<HTMLInputElement>(null);
  async function refresh() {
    setRefreshing(true); setConnectionError('');
    try { const list = await window.lens.devices(); setDevices(list); setSerial(current => list.some(d => d.serial === current) ? current : list.find(d => d.state === 'device')?.serial ?? list[0]?.serial ?? ''); }
    catch (e) { setConnectionError(cleanError(e)); setDevices([]); } finally { setRefreshing(false); }
  }
  async function action(fn: () => Promise<unknown>) { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(cleanError(e)); } finally { setBusy(false); } }
  useEffect(() => {
    if (!window.lens) { setError('Desktop bridge unavailable. Launch LogCat Studio using the desktop executable or npm run dev.'); return; }
    const unsubscribe = window.lens.onEvent(useLens.getState().event);
    void window.lens.sync().catch(e => setError(cleanError(e))); void window.lens.settings().then(setSettings); void refresh();
    const keyboard = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); search.current?.focus(); } if (e.key === 'Escape' && !connection.current?.open && !helpDialog.current?.open) useLens.getState().select(null); };
    window.addEventListener('keydown', keyboard); return () => { unsubscribe(); window.removeEventListener('keydown', keyboard); };
  }, []);
  useEffect(() => { const timer = setTimeout(() => { void window.lens?.filters(filters).catch(e => setError(cleanError(e))); }, 180); return () => clearTimeout(timer); }, [filters]);
  useEffect(() => { if (help) helpDialog.current?.showModal(); }, [help]);
  const active = state.phase === 'capturing'; const startingCapture = state.phase === 'starting'; const demo = state.mode === 'demo'; const currentDevice = devices.find(d => d.serial === serial);
  const total = state.stats.retained; const openConnection = () => connection.current?.showModal();
  function start() {
    if (!serial) { openConnection(); return; }
    if (pid && (!/^\d+$/.test(pid) || Number(pid) <= 0 || Number(pid) > 2147483647)) { setError('PID must be a positive integer.'); return; }
    void action(() => window.lens.start({ serial, pid: pid ? Number(pid) : undefined, tags: tags.split(',').map(s => s.trim()).filter(Boolean) }));
  }
  function navigate(patch: Partial<typeof filters>) { useLens.getState().setFilters({ ...defaultFilters, ...patch }); }
  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><div className="brand-mark"><Activity size={23} strokeWidth={2.3} /></div><div>LogCat <span>Studio</span><small>ANDROID NETWORK INSPECTOR</small></div></div>
      <div className="workspace-label">WORKSPACE <span>LOCAL</span></div>
      <nav aria-label="Workspace"><button className={!filters.status && !filters.format ? 'nav-item active' : 'nav-item'} onClick={() => navigate({})}><Layers size={17} />All requests <span className="nav-count">{total}</span></button><button className={`nav-item ${filters.status === '5xx' ? 'active' : ''}`} onClick={() => navigate({ status: '5xx' })}><CircleAlert size={17} />Server errors</button></nav>
      <div className="nav-section-label">LOG SOURCES</div><nav aria-label="Log sources"><button className={`nav-item ${filters.format === 'okhttp' ? 'active' : ''}`} onClick={() => navigate({ format: 'okhttp' })}><span className="source-mark okhttp" />OkHttp / Retrofit</button><button className={`nav-item ${filters.format === 'ktor-default' ? 'active' : ''}`} onClick={() => navigate({ format: 'ktor-default' })}><span className="source-mark ktor" />Ktor Client</button></nav>
      <div className="sidebar-bottom"><div className="device-card"><div className="device-icon"><Smartphone size={20} /><span className={active ? 'online-indicator' : 'offline-indicator'} /></div><strong>{active ? devices.find(d => d.serial === state.serial)?.model ?? state.serial : 'Android device'}</strong><span>{active ? 'Connected via ADB' : demo ? 'Demo capture loaded' : currentDevice ? currentDevice.model : 'No device connected'}</span><button onClick={openConnection}><Cable size={14} />{active ? 'Connection settings' : 'Connect device'}<ChevronDown size={13} /></button></div>
        <button className="nav-item help-link" onClick={() => setHelp(true)}><BookOpen size={16} />Getting started<ArrowDownToLine size={13} className="help-arrow" /></button><div className="local-note"><ShieldCheck size={13} />Local capture. Your data stays here.</div>
      </div>
    </aside>
    <main className={`main-workspace ${selected ? 'detail-open' : ''}`}>
      <header className="main-header"><div className="breadcrumb">Workspace <span>/</span> Network</div><div className="header-bottom"><div><h1>Network activity {demo && <span className="demo-badge"><FlaskConical size={12} /> DEMO</span>}</h1><p>A clear view of every request.</p></div><div className="capture-controls"><button className="icon-button settings-button" title="Connection settings" aria-label="Connection settings" onClick={openConnection}><Settings2 size={17} /></button><button className={`button ${active || startingCapture ? 'stop-button' : 'primary'}`} disabled={busy && !startingCapture} title={!active && total ? 'Starting a new capture replaces current history' : undefined} onClick={() => active || startingCapture ? void action(() => window.lens.stop()) : start()}>{active || startingCapture ? <Square size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}{startingCapture ? 'Cancel startup' : busy ? 'Working…' : active ? 'Stop capture' : total ? 'Start new capture' : 'Start capture'}</button></div></div></header>
      {(error || state.phase === 'error') && <div className="error-banner" role="alert"><CircleAlert size={16} /><span>{error || state.message}</span>{error && <button className="icon-button" aria-label="Dismiss error" onClick={() => setError('')}><X size={14} /></button>}</div>}
      <div className="capture-strip"><span><span className={`live-dot ${active ? 'live' : demo ? 'demo' : ''}`} />{active ? 'LIVE CAPTURE' : demo ? 'SAMPLE CAPTURE' : state.phase === 'stopped' ? 'CAPTURE STOPPED' : 'READY TO CAPTURE'}</span><span className="capture-strip-description">{demo ? 'Synthetic traffic · explore without a device' : active ? state.serial : total ? 'Starting a new capture replaces this history' : 'Connect a device or emulator to get started'}</span><button className={`follow-button ${follow ? 'enabled' : ''}`} aria-pressed={follow} onClick={() => setFollow(!follow)}><ArrowDownToLine size={13} />Follow latest</button></div>
      <div className="filter-toolbar"><div className="search-field"><Search size={16} /><input ref={search} aria-label="Search requests" placeholder="Search URL, method, or status…" value={filters.search} onChange={e => useLens.getState().setFilters({ search: e.target.value })} /><kbd>Ctrl F</kbd></div><FilterControls /><button className="icon-button" aria-label="Clear captured requests" title="Clear captured requests" disabled={busy || !total} onClick={() => void action(() => window.lens.clear())}><Trash2 size={16} /></button></div>
      <div className="results-heading"><div><span>Requests</span><span className="count">{count}</span>{Object.values(filters).some(Boolean) && <button className="reset-link" onClick={() => navigate({})}>Reset filters</button>}</div><label><Filter size={12} /><select aria-label="Capture quality" value={filters.quality} onChange={e => useLens.getState().setFilters({ quality: e.target.value as typeof filters.quality })}><option value="">All captures</option><option value="incomplete">Incomplete</option><option value="ambiguous">Ambiguous</option><option value="unmatched">Unmatched</option></select></label></div>
      <InspectionWorkspace>
        <RequestList follow={follow} busy={busy} onDemo={() => void action(() => window.lens.demo())} />
        <Inspector />
      </InspectionWorkspace>
      <footer className="statusbar"><span><Terminal size={12} />{demo ? 'Demo · no device traffic' : active ? 'ADB stream active' : 'ADB stream inactive'}</span><span>{total.toLocaleString()} retained <i />{(state.stats.bytes / 1024 / 1024).toFixed(1)} MB payload <i />{state.stats.evicted} evicted {state.stats.dropped > 0 && <b> · {state.stats.dropped} dropped</b>}{state.stats.truncated > 0 && <b> · {state.stats.truncated} truncated</b>}</span><span className="statusbar-version">LogCat Studio 1.0</span></footer>
    </main>
    <dialog ref={connection} className="connection-dialog"><div className="dialog-title"><div><h2>Connect your device</h2><p>Capture HTTP logs over Android Debug Bridge.</p></div><button className="icon-button" aria-label="Close connection settings" onClick={() => connection.current?.close()}><X size={18} /></button></div>
      <div className="field-label">ANDROID DEVICE<button className="text-button" disabled={refreshing} onClick={() => void refresh()}><RefreshCw size={13} className={refreshing ? 'spinning' : ''} />Refresh</button></div><select className="device-select" aria-label="Android device" value={serial} onChange={e => setSerial(e.target.value)}><option value="">{devices.length ? 'Select a device' : 'No devices found'}</option>{devices.map(d => <option key={d.serial} value={d.serial}>{d.model} · {d.serial} · {d.state}</option>)}</select>
      {connectionError && <div className="warning">{connectionError}</div>}{currentDevice && currentDevice.state !== 'device' && <div className="warning">{currentDevice.state === 'unauthorized' ? 'Unlock your device and accept the USB debugging authorization prompt.' : `Device is ${currentDevice.state}. Reconnect it, then refresh.`}</div>}
      <div className="connection-fields"><label>Process ID <span>optional</span><input placeholder="All processes" inputMode="numeric" value={pid} onChange={e => setPid(e.target.value)} /></label><label>Logger tags <span>optional</span><input placeholder="OkHttp, HttpClient" value={tags} onChange={e => setTags(e.target.value)} /></label></div>
      <div className="adb-path"><span>ADB EXECUTABLE</span><code title={settings.adbPath}>{settings.adbPath || 'Auto-detect from Android SDK or PATH'}</code><button className="button secondary" onClick={() => void action(async () => { setSettings(await window.lens.chooseAdb()); await refresh(); })}>Choose executable</button></div>
      <div className="connection-tip"><InfoIcon /><p>Enable USB debugging and HTTP body logging in your Android app. ADB connects to the device; it does not enable application logging.</p></div><div className="dialog-actions"><button className="button secondary" disabled={busy || active} onClick={() => { connection.current?.close(); void action(() => window.lens.demo()); }}><FlaskConical size={15} />Try demo</button><button className="button primary" disabled={busy || active || currentDevice?.state !== 'device'} onClick={() => { connection.current?.close(); start(); }}><Play size={13} />Start capture</button></div>
    </dialog>
    <dialog ref={helpDialog} className="connection-dialog help-dialog" onClose={() => setHelp(false)}><div className="dialog-title"><h2>Your first capture</h2><button className="icon-button" aria-label="Close getting started" onClick={() => helpDialog.current?.close()}><X size={18} /></button></div><ol><li><strong>Install Android Platform-Tools</strong><p>LogCat Studio uses your existing adb executable. Choose its location in Connection settings if it is not detected.</p></li><li><strong>Authorize the Android device</strong><p>Enable Developer options → USB debugging, connect via USB, and accept the authorization prompt. Emulators also appear in the device list.</p></li><li><strong>Enable HTTP logging in your debug build</strong><p>OkHttp: HttpLoggingInterceptor.Level.BODY. Ktor: install Logging with LogLevel.ALL and an Android logger. Do not log sensitive values in production.</p></li><li><strong>Start capture and use your app</strong><p>Only recognized HTTP blocks appear. Missing or ambiguous information is labeled instead of guessed. Select a request for headers and formatted bodies.</p></li></ol><div className="connection-tip"><ShieldCheck size={18} /><p>Captures stay in memory. Closing LogCat Studio discards them. It does not clear your device’s logcat buffer.</p></div></dialog>
  </div>;
}
function InfoIcon() { return <Braces size={20} />; }
function cleanError(e: unknown) { return (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': Error: /, ''); }
