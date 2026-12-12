import { expect, it } from 'vitest';
import { Publisher } from '../src/capture/publisher';
import { emptyStats, type Summary } from '../src/shared/model';
import type { AppEvent } from '../src/shared/contracts';
const row = (id: string, revision = 1): Summary => ({ id, revision, method: 'GET', url: 'https://api.test/' + id, timestamp: '', receivedAt: 1, format: 'okhttp', quality: 'unmatched', capture: 'open', outcome: 'pending', warnings: 0 });
it('sends one batch until acknowledged and coalesces latest revisions', () => {
  const events: AppEvent[] = []; const p = new Publisher(e => events.push(e)); p.reset(1, 0); p.update([row('a')], emptyStats); p.pump();
  p.update([row('a', 2), row('b')], emptyStats); p.pump();
  expect(events.filter(e => e.type === 'batch')).toHaveLength(1);
  const first = events.find(e => e.type === 'batch')!; if (first.type !== 'batch') throw Error('missing batch');
  p.ack(first.seq); p.pump();
  const last = events.at(-1); expect(last?.type).toBe('batch'); if (last?.type === 'batch') expect(last.rows.map(r => r.revision)).toEqual([2, 1]);
});
it('publishes removals and ignores stale acknowledgements after reset', () => {
  const events: AppEvent[] = []; const p = new Publisher(e => events.push(e)); p.reset(1, 0); p.update([row('a')], emptyStats); p.pump();
  const first = events.at(-1); if (first?.type !== 'batch') throw Error('missing batch'); p.ack(first.seq);
  p.update([], emptyStats); p.pump(); const removed = events.at(-1); if (removed?.type !== 'batch') throw Error('missing removal'); expect(removed.removed).toEqual(['a']);
  p.reset(2, 0); p.update([row('b')], emptyStats); p.pump(); p.ack(first.seq); p.pump();
  expect(events.filter(e => e.type === 'batch' && e.generation === 2)).toHaveLength(1);
});
it('splits large histories into bounded batches', () => {
  const events: AppEvent[] = []; const p = new Publisher(e => events.push(e)); p.reset(1, 0); p.update(Array.from({ length: 5000 }, (_, i) => row(String(i))), emptyStats); p.pump();
  const e = events.at(-1); expect(e?.type).toBe('batch'); expect(Buffer.byteLength(JSON.stringify(e))).toBeLessThan(256 * 1024);
  if (e?.type === 'batch') expect(e.rows.length).toBeLessThan(5000);
});
it('retries an unacknowledged batch without building an unbounded queue', () => {
  const events: AppEvent[] = []; const p = new Publisher(e => events.push(e)); p.reset(1, 0); p.update([row('a')], emptyStats);
  p.pump(0); p.pump(500); expect(events.filter(e => e.type === 'batch')).toHaveLength(1);
  p.pump(1100); const batches = events.filter(e => e.type === 'batch'); expect(batches).toHaveLength(2);
  expect(batches[1].seq).toBe(batches[0].seq);
});
