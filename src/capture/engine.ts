import { randomUUID } from 'node:crypto';
import type { Filters, Format, Message, Transaction } from '../shared/model';
import { LIMITS } from '../shared/limits';
import { LogFramer, type LogRecord } from './framer';
import { clip, TransactionStore } from './store';
interface Section { id: string; side: 'request' | 'response'; phase: 'headers' | 'body'; format: Format; seen: number }
interface Options { maxTransactions?: number; maxBody?: number; maxBytes?: number; serial?: string; generation?: number; tags?: string[]; pid?: number }
const message = (): Message => ({ headers: [], headersCompleteness: 'unknown', body: { state: 'unknown', raw: '', capturedBytes: 0, completeness: 'unknown' } });
export class CaptureEngine {
  store: TransactionStore;
  private framer: LogFramer;
  private sections = new Map<string, Section>();
  private pending = new Map<string, number>();
  private metadata = new Map<string, number>();
  private session = randomUUID();
  private key(r: LogRecord) { return `${r.pid}/${r.tid}/${r.tag}`; }
  constructor(private options: Options = {}) {
    this.store = new TransactionStore(options.maxTransactions, options.maxBytes);
    this.framer = this.makeFramer();
  }
  private makeFramer() { return new LogFramer(r => this.record(r), () => { this.store.stats.dropped++; this.interrupt('Oversized log line; capture has a gap'); }); }
  feed(chunk: Buffer) { this.framer.feed(chunk); this.prune(); }
  list(filters?: Filters) { return this.store.list(filters); }
  clear() {
    this.options = { ...this.options, generation: (this.options.generation ?? 0) + 1 };
    this.store = new TransactionStore(this.options.maxTransactions, this.options.maxBytes);
    this.sections.clear(); this.pending.clear(); this.metadata.clear(); this.framer = this.makeFramer(); this.session = randomUUID();
  }
  finish(reason = 'Capture stopped before all log sections were observed') { this.framer.finish(); this.interrupt(reason); }
  private warn(t: Transaction, warning: string) { if (!t.warnings.includes(warning) && t.warnings.length < 12) t.warnings.push(warning); }
  private interrupt(reason: string) {
    for (const t of this.store.values()) if (t.capture === 'open') { t.capture = 'incomplete'; this.warn(t, reason); this.store.put(t); }
    this.sections.clear(); this.pending.clear();
  }
  tick(now = Date.now()) {
    for (const [key, s] of this.sections) if (now - s.seen > LIMITS.sectionIdle) {
      const t = this.store.get(s.id); if (t) { t.capture = 'incomplete'; this.warn(t, 'Log section ended without a closing marker'); this.store.put(t); }
      this.sections.delete(key);
    }
    for (const [id, seen] of this.pending) if (now - seen > LIMITS.pendingIdle) {
      const t = this.store.get(id); if (t) { t.capture = 'incomplete'; this.warn(t, 'Response not observed within the correlation window'); this.store.put(t); }
      this.pending.delete(id);
    }
    this.prune();
  }
  private prune() {
    for (const [key, section] of this.sections) if (!this.store.get(section.id)) this.sections.delete(key);
    for (const id of this.pending.keys()) if (!this.store.get(id)) this.pending.delete(id);
    for (const id of this.metadata.keys()) if (!this.store.get(id)) this.metadata.delete(id);
  }
  private create(r: LogRecord, format: Format, side: 'request' | 'response', url?: string): Transaction {
    const t: Transaction = { id: randomUUID(), revision: 0, sessionId: this.session, generation: this.options.generation ?? 0,
      source: { deviceSerial: this.options.serial ?? 'fixture', pid: r.pid, tag: r.tag, format, library: format === 'ktor-default' ? 'ktor' : 'unknown', [side === 'request' ? 'requestTid' : 'responseTid']: r.tid },
      timestamp: { rawDevice: r.timestamp, receivedAtMs: Date.now() }, url: url ? clip(url, LIMITS.url) : undefined,
      outcome: side === 'request' ? 'pending' : 'unknown', capture: 'open', warnings: [],
      correlation: { confidence: 'unmatched', reason: side === 'request' ? 'Waiting for an observed response' : 'Request not observed' } };
    if (url && Buffer.byteLength(url) > LIMITS.url) this.warn(t, 'URL truncated at capture limit; cannot safely correlate');
    if (side === 'request') { t.request = message(); this.pending.set(t.id, Date.now()); }
    this.store.put(t); return t;
  }
  private activate(r: LogRecord, t: Transaction, side: Section['side']) {
    const key = this.key(r); const old = this.sections.get(key);
    if (old && old.id !== t.id) {
      const previous = this.store.get(old.id);
      if (previous) {
        if (old.format === 'ktor-default' && old.phase === 'headers') {
          if (old.side === 'response') previous.capture = previous.warnings.length ? 'incomplete' : 'closed';
        } else { previous.capture = 'incomplete'; this.warn(previous, 'Another HTTP block started before a closing marker'); }
        this.store.put(previous);
      }
    }
    this.sections.set(key, { id: t.id, side, phase: 'headers', format: t.source.format, seen: Date.now() });
    while (this.sections.size > LIMITS.sections) {
      const oldest = this.sections.entries().next().value!; const row = this.store.get(oldest[1].id);
      if (row) { row.capture = 'incomplete'; this.warn(row, 'Active section limit reached'); this.store.put(row); }
      this.sections.delete(oldest[0]);
    }
    while (this.pending.size > LIMITS.sections) {
      const id = this.pending.keys().next().value!; const row = this.store.get(id);
      if (row) { row.capture = 'incomplete'; this.warn(row, 'Pending request limit reached'); this.store.put(row); }
      this.pending.delete(id);
    }
  }
  private candidates(r: LogRecord, format: Format, url?: string) {
    return [...this.pending.keys()].map(id => this.store.get(id)).filter((t): t is Transaction => !!t && t.source.pid === r.pid && t.source.tag === r.tag && t.source.format === format && !t.response && !t.warnings.some(w => w.startsWith('URL truncated')) && (url ? t.url === url : t.source.requestTid === r.tid));
  }
  private correlate(r: LogRecord, format: Format, url?: string): Transaction | undefined {
    const candidates = this.candidates(r, format, url);
    if (candidates.length === 1 && candidates[0].correlation.confidence !== 'ambiguous') {
      const t = candidates[0]; this.pending.delete(t.id);
      t.correlation = { confidence: 'heuristic', reason: !url ? 'Unique pending request on the same process, tag and thread; failure URL not logged' : t.source.requestTid === r.tid ? 'Unique compatible URL, process, tag and thread' : 'Unique compatible URL, process and tag; thread changed' };
      for (const [key, s] of this.sections) if (s.id === t.id) this.sections.delete(key);
      return t;
    }
    if (candidates.length > 1) for (const t of candidates) { t.correlation = { confidence: 'ambiguous', reason: 'Multiple pending requests share this URL', candidateIds: candidates.filter(c => c.id !== t.id).slice(0, 20).map(c => c.id) }; this.store.put(t); }
    return undefined;
  }
  private response(r: LogRecord, format: Format, status: number, statusText: string, url?: string, ms?: number) {
    const candidates = this.candidates(r, format, url);
    const t = (url ? this.correlate(r, format, url) : undefined) ?? this.create(r, format, 'response', url);
    if (url && (candidates.length > 1 || candidates.some(c => c.correlation.confidence === 'ambiguous'))) t.correlation = { confidence: 'ambiguous', reason: 'Response belongs to an ambiguous request group', candidateIds: candidates.slice(0, 20).map(c => c.id) };
    t.response = { ...message(), statusCode: status, statusText: clip(statusText, 256) }; t.responseUrl = url ? clip(url, LIMITS.url) : undefined;
    t.responseTimestamp = { rawDevice: r.timestamp, receivedAtMs: Date.now() }; t.source.responseTid = r.tid; t.outcome = 'response-observed';
    if (ms !== undefined) t.timing = { headersMs: ms, source: 'logged' };
    this.store.put(t); this.activate(r, t, 'response');
  }
  private append(t: Transaction, m: Message, text: string) {
    if (m.body.state === 'truncated') return false;
    const addition = (m.body.state === 'captured' ? '\n' : '') + text;
    const remaining = (this.options.maxBody ?? LIMITS.body) - m.body.capturedBytes;
    if (Buffer.byteLength(addition) > remaining) {
      const retained = clip(addition, remaining); m.body.raw += retained; m.body.capturedBytes += Buffer.byteLength(retained); m.body.state = 'truncated'; m.body.completeness = 'partial'; this.store.stats.truncated++;
      this.warn(t, 'Body truncated at capture limit');
    } else { m.body.raw += addition; m.body.capturedBytes += Buffer.byteLength(addition); m.body.state = 'captured'; }
    return true;
  }
  private end(r: LogRecord, s: Section, t: Transaction, text: string) {
    const m = t[s.side]; if (!m) return;
    if (/omitted|unreadable|\(streaming\)/i.test(text)) { m.body.state = 'omitted'; m.body.omissionReason = clip(text, 512); }
    else if (/\b0-byte body/.test(text) && m.body.state === 'unknown') { m.body.state = 'empty'; m.body.completeness = 'complete'; }
    if (m.body.state === 'captured') m.body.completeness = 'complete';
    if (m.headersCompleteness !== 'partial') m.headersCompleteness = 'complete';
    if (s.side === 'response') { t.capture = t.warnings.length ? 'incomplete' : 'closed'; const ms = /\((\d+(?:\.\d+)?)ms/.exec(text); if (ms) t.timing = { ...t.timing, totalMs: Number(ms[1]), source: 'logged' }; }
    this.sections.delete(this.key(r)); this.store.put(t);
  }
  private record(r: LogRecord) {
    this.store.stats.lines++;
    if (this.options.pid && this.options.pid !== r.pid) return;
    if (this.options.tags?.length && !this.options.tags.includes(r.tag)) return;
    let text = r.text; if (text.startsWith('HttpClient: ')) text = text.slice(12);
    const key = this.key(r); let s = this.sections.get(key); let t = s ? this.store.get(s.id) : undefined;
    if (s && t && s.phase === 'body') {
      const end = s.format === 'okhttp' ? (s.side === 'request' ? /^--> END / : /^<-- END HTTP/).test(text) : text === 'BODY END';
      if (end) { this.end(r, s, t, text); return; }
      // A new HTTP start after a lost terminator is a discontinuity, not more JSON.
      if (!/^(?:--> [A-Z]+ https?:\/\/|<-- \d{3}|REQUEST: https?:\/\/|RESPONSE: \d{3}|<-- HTTP FAILED:)/.test(text)) {
        const changed = this.append(t, t[s.side]!, text); s.seen = Date.now(); if (changed) this.store.put(t); return;
      }
      t.capture = 'incomplete'; this.warn(t, 'HTTP boundary encountered inside an unfinished body'); this.store.put(t);
    }
    const request = /^--> ([A-Z]+) (https?:\/\/\S+)/.exec(text);
    if (request) { t = this.create(r, 'okhttp', 'request', request[2]); t.method = request[1].slice(0, 32); this.store.put(t); this.activate(r, t, 'request'); return; }
    const response = /^<-- (\d{3})(?:\s+(.*))?$/.exec(text);
    if (response) {
      const rest = response[2] ?? ''; const url = /https?:\/\/\S+/.exec(rest)?.[0]; const ms = /\((\d+(?:\.\d+)?)ms/.exec(rest)?.[1];
      this.response(r, 'okhttp', Number(response[1]), rest.split(/https?:\/\/|\(/)[0].trim(), url, ms ? Number(ms) : undefined); return;
    }
    if (text.startsWith('<-- HTTP FAILED:') || /^REQUEST: .* failed with exception:/.test(text)) {
      const format = text.startsWith('<--') ? 'okhttp' : 'ktor-default'; const url = /https?:\/\/[^\s)]+/.exec(text)?.[0];
      const candidates = this.candidates(r, format, url);
      t = this.correlate(r, format, url) ?? this.create(r, format, 'response', url);
      if (candidates.length > 1 || candidates.some(c => c.correlation.confidence === 'ambiguous')) t.correlation = { confidence: 'ambiguous', reason: 'Failure belongs to an ambiguous request group', candidateIds: candidates.slice(0, 20).map(c => c.id) };
      t.failure = clip(text, 2048); t.outcome = 'transport-failed'; t.capture = 'closed'; this.pending.delete(t.id); this.sections.delete(key); this.store.put(t); return;
    }
    const ktorRequest = /^REQUEST: (https?:\/\/\S+)/.exec(text);
    if (ktorRequest) { t = this.create(r, 'ktor-default', 'request', ktorRequest[1]); this.activate(r, t, 'request'); return; }
    const ktorResponse = /^RESPONSE: (\d{3})(.*)/.exec(text);
    if (ktorResponse) { this.response(r, 'ktor-default', Number(ktorResponse[1]), ktorResponse[2].trim()); return; }
    s = this.sections.get(key); t = s ? this.store.get(s.id) : undefined;
    if (!s || !t) return;
    s.seen = Date.now(); const m = t[s.side]; if (!m) return;
    if (s.format === 'okhttp') {
      if ((s.side === 'request' ? /^--> END / : /^<-- END HTTP/).test(text)) { this.end(r, s, t, text); return; }
      if (text === '') { s.phase = 'body'; if (m.headersCompleteness !== 'partial') m.headersCompleteness = 'complete'; return; }
    } else {
      if (text.startsWith('METHOD: ')) { t.method = text.slice(8).trim().slice(0, 32); this.store.put(t); return; }
      if (text.startsWith('FROM: ') && s.side === 'response') {
        const url = text.slice(6).trim(); const candidates = this.candidates(r, 'ktor-default', url); const match = this.correlate(r, 'ktor-default', url);
        if (match) {
          match.response = t.response; match.responseUrl = clip(url, LIMITS.url); match.responseTimestamp = t.responseTimestamp;
          match.source.responseTid = r.tid; match.outcome = 'response-observed'; this.store.delete(t.id); this.metadata.delete(t.id);
          t = match; s.id = match.id; this.sections.set(key, s);
        } else { t.url = clip(url, LIMITS.url); t.responseUrl = t.url; if (candidates.length > 1 || candidates.some(c => c.correlation.confidence === 'ambiguous')) t.correlation = { confidence: 'ambiguous', reason: 'Response belongs to an ambiguous request group', candidateIds: candidates.slice(0, 20).map(c => c.id) }; }
        this.store.put(t); return;
      }
      if (text === 'BODY START') { s.phase = 'body'; if (m.headersCompleteness !== 'partial') m.headersCompleteness = 'complete'; return; }
      if (text === 'BODY END') { this.end(r, s, t, text); return; }
      if (/^(?:COMMON HEADERS|CONTENT HEADERS|BODY Content-Type:)/.test(text)) return;
      text = text.replace(/^-> /, '');
    }
    const header = /^([^:\s][^:]*):\s?(.*)$/.exec(text);
    if (header) {
      const used = this.metadata.get(t.id) ?? 0; const size = Buffer.byteLength(text);
      if (used + size <= LIMITS.metadata && m.headers.length < 256) { m.headers.push({ name: header[1], value: header[2] }); this.metadata.set(t.id, used + size); }
      else { this.warn(t, 'Headers truncated at capture limit'); m.headersCompleteness = 'partial'; }
      this.store.put(t);
    }
  }
}
