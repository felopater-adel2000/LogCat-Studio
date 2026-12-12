import { LIMITS } from '../shared/limits';
import { defaultFilters, emptyStats, type Filters, type Stats, type Summary, type Transaction } from '../shared/model';
export function clip(text: string, limit: number): string {
  const b = Buffer.from(text); if (b.length <= limit) return text;
  return b.subarray(0, Math.max(0, limit)).toString('utf8').replace(/\uFFFD$/, '');
}
export function summary(t: Transaction): Summary {
  return { id: t.id, revision: t.revision, method: t.method, url: t.url ?? t.responseUrl, status: t.response?.statusCode,
    duration: t.timing?.totalMs ?? t.timing?.headersMs, timestamp: t.timestamp.rawDevice, receivedAt: t.timestamp.receivedAtMs,
    format: t.source.format, quality: t.correlation.confidence, capture: t.capture, outcome: t.outcome, warnings: t.warnings.length };
}
export function matches(t: Transaction, f: Filters): boolean {
  const status = t.response?.statusCode?.toString() ?? '';
  return (!f.search || `${t.method ?? ''} ${t.url ?? t.responseUrl ?? ''} ${status}`.toLowerCase().includes(f.search.toLowerCase())) &&
    (!f.method || f.method.split(',').includes(t.method ?? '')) &&
    (!f.status || (f.status.endsWith('xx') ? status.startsWith(f.status[0]) : status === f.status)) &&
    (!f.format || t.source.format === f.format) &&
    (!f.quality || (f.quality === 'incomplete' ? t.capture === 'incomplete' : t.correlation.confidence === f.quality));
}
export class TransactionStore {
  private rows = new Map<string, Transaction>();
  private sizes = new Map<string, { bytes: number; summary: number }>();
  private summaryBytes = 0;
  stats: Stats = { ...emptyStats };
  constructor(private maxTransactions = LIMITS.transactions, private maxBytes = LIMITS.bytes) {}
  get(id: string) { return this.rows.get(id); }
  values() { return [...this.rows.values()]; }
  list(filters = defaultFilters) { return this.values().filter(t => matches(t, filters)); }
  delete(id: string) {
    const previous = this.sizes.get(id);
    if (previous) { this.stats.bytes -= previous.bytes; this.summaryBytes -= previous.summary; }
    this.rows.delete(id); this.sizes.delete(id); this.stats.retained = this.rows.size;
  }
  put(t: Transaction) {
    t.revision++;
    const previous = this.sizes.get(t.id);
    // Do not repeatedly serialize growing body strings for each physical log line.
    const metadata = { ...t, request: t.request ? { ...t.request, body: { ...t.request.body, raw: '' } } : undefined,
      response: t.response ? { ...t.response, body: { ...t.response.body, raw: '' } } : undefined };
    const size = { bytes: Buffer.byteLength(JSON.stringify(metadata)) + (t.request?.body.capturedBytes ?? 0) + (t.response?.body.capturedBytes ?? 0), summary: Buffer.byteLength(JSON.stringify(summary(t))) };
    this.stats.bytes += size.bytes - (previous?.bytes ?? 0); this.summaryBytes += size.summary - (previous?.summary ?? 0);
    this.rows.set(t.id, t); this.sizes.set(t.id, size);
    while (this.rows.size > this.maxTransactions || this.stats.bytes > this.maxBytes || this.summaryBytes > LIMITS.summaryBytes) {
      const victim = this.values().find(row => row.capture !== 'open') ?? this.rows.values().next().value;
      if (!victim) break;
      this.delete(victim.id); this.stats.evicted++;
    }
    this.stats.retained = this.rows.size;
  }
}
