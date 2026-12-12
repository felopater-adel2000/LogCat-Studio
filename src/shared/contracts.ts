import { z } from 'zod';
import type { CaptureState, Device, Filters, Settings, StartOptions, Stats, Summary } from './model';
const filtersSchema = z.object({ search: z.string().max(512), method: z.string().max(128), status: z.string().regex(/^(?:[1-5]xx|[1-5]\d{2})?$/), format: z.enum(['', 'okhttp', 'ktor-default']), quality: z.enum(['', 'incomplete', 'ambiguous', 'unmatched']) }).strict();
export const commandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('devices') }), z.object({ type: z.literal('sync') }),
  z.object({ type: z.literal('start'), options: z.object({ serial: z.string().min(1).max(256).regex(/^[\w.:[\]-]+$/), pid: z.number().int().positive().max(2147483647).optional(), tags: z.array(z.string().min(1).max(128)).max(20).optional() }).strict() }),
  z.object({ type: z.literal('demo') }), z.object({ type: z.literal('stop') }), z.object({ type: z.literal('clear') }),
  z.object({ type: z.literal('filters'), filters: filtersSchema }),
  z.object({ type: z.literal('ack'), seq: z.number().int().nonnegative() }),
  z.object({ type: z.literal('detail'), id: z.string().max(100), offset: z.number().int().min(0).max(4 * 1024 * 1024), revision: z.number().int().optional(), generation: z.number().int() })
]);
export type Command = z.infer<typeof commandSchema>;
export type AppEvent =
  | { type: 'reset'; generation: number; query: number }
  | { type: 'batch'; generation: number; query: number; seq: number; rows: Summary[]; removed: string[]; stats: Stats }
  | { type: 'state'; state: CaptureState };
export interface DetailPart { chunk: string; done: boolean; revision: number; missing?: boolean; changed?: boolean }
export interface Api {
  devices(): Promise<Device[]>;
  settings(): Promise<Settings>;
  chooseAdb(): Promise<Settings>;
  copyText(text: string): Promise<void>;
  start(options: StartOptions): Promise<void>;
  demo(): Promise<void>; stop(): Promise<void>; clear(): Promise<void>; sync(): Promise<void>;
  filters(filters: Filters): Promise<void>; ack(seq: number): void;
  detail(id: string, offset: number, generation: number, revision?: number): Promise<DetailPart>;
  onEvent(listener: (event: AppEvent) => void): () => void;
}
declare global { interface Window { lens: Api } }
