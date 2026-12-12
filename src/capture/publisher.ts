import type { AppEvent } from '../shared/contracts';
import type { Stats, Summary } from '../shared/model';
import { emptyStats } from '../shared/model';
import { LIMITS } from '../shared/limits';
export class Publisher {
  private desired = new Map<string, Summary>();
  private sent = new Map<string, Summary>();
  private flight?: { seq: number; rows: Summary[]; removed: string[]; sentAt: number; retries: number };
  private generation = 0; private query = 0; private sequence = 0;
  private stats: Stats = { ...emptyStats };
  constructor(private send: (event: AppEvent) => void) {}
  reset(generation: number, query: number) { this.generation = generation; this.query = query; this.sent.clear(); this.flight = undefined; this.send({ type: 'reset', generation, query }); }
  update(rows: Summary[], stats: Stats) { this.desired = new Map(rows.map(r => [r.id, r])); this.stats = { ...stats }; }
  ack(seq: number) {
    if (seq !== this.flight?.seq) return;
    for (const id of this.flight.removed) this.sent.delete(id);
    for (const row of this.flight.rows) this.sent.set(row.id, row);
    this.flight = undefined;
  }
  pump(now = Date.now()) {
    if (this.flight) {
      if (now - this.flight.sentAt < 1000) return;
      if (this.flight.retries >= 3) this.reset(this.generation, this.query + 1);
      else {
        this.flight.sentAt = now; this.flight.retries++;
        this.send({ type: 'batch', seq: this.flight.seq, rows: this.flight.rows, removed: this.flight.removed, generation: this.generation, query: this.query, stats: this.stats }); return;
      }
    }
    const rows: Summary[] = [], removed: string[] = []; let bytes = 1024;
    for (const id of this.sent.keys()) if (!this.desired.has(id)) { removed.push(id); bytes += id.length + 4; if (bytes > LIMITS.batch - 1024) break; }
    for (const [id, row] of this.desired) {
      if (this.sent.get(id)?.revision === row.revision) continue;
      const size = Buffer.byteLength(JSON.stringify(row)) + 1;
      if (bytes + size > LIMITS.batch) break;
      rows.push(row); bytes += size;
    }
    if (!rows.length && !removed.length) return;
    this.flight = { seq: ++this.sequence, rows, removed, sentAt: now, retries: 0 };
    this.send({ type: 'batch', seq: this.flight.seq, rows, removed, generation: this.generation, query: this.query, stats: this.stats });
  }
}
