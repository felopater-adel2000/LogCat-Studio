import { create } from 'zustand';
import type { AppEvent } from '../../shared/contracts';
import { defaultFilters, emptyStats, type CaptureState, type Filters, type Summary } from '../../shared/model';
interface Store {
  rows: Summary[]; generation: number; query: number; selected: string | null; filters: Filters; state: CaptureState;
  select(id: string | null): void; setFilters(patch: Partial<Filters>): void; event(event: AppEvent): void;
}
export const useLens = create<Store>((set, get) => ({
  rows: [], generation: 0, query: 0, selected: null, filters: { ...defaultFilters },
  state: { phase: 'idle', mode: 'live', serial: '', message: 'Ready to connect', generation: 0, stats: { ...emptyStats } },
  select: selected => set({ selected }), setFilters: patch => set({ filters: { ...get().filters, ...patch } }),
  event: event => {
    if (event.type === 'state') { set({ state: event.state }); return; }
    if (event.type === 'reset') { set({ rows: [], generation: event.generation, query: event.query, selected: event.generation !== get().generation ? null : get().selected }); return; }
    if (event.generation !== get().generation || event.query !== get().query) { window.lens.ack(event.seq); return; }
    const rows = new Map(get().rows.map(r => [r.id, r]));
    event.removed.forEach(id => rows.delete(id)); event.rows.forEach(r => rows.set(r.id, r));
    set({ rows: [...rows.values()].sort((a, b) => b.receivedAt - a.receivedAt || b.timestamp.localeCompare(a.timestamp)), state: { ...get().state, stats: event.stats } });
    window.lens.ack(event.seq);
  }
}));
