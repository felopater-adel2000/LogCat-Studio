export type Header = { name: string; value: string };
export type Format = 'okhttp' | 'ktor-default';
export type BodyState = 'unknown' | 'empty' | 'captured' | 'omitted' | 'truncated';
export interface Body { state: BodyState; raw: string; capturedBytes: number; completeness: 'complete' | 'partial' | 'unknown'; omissionReason?: string }
export interface Message { headers: Header[]; body: Body; headersCompleteness: 'complete' | 'partial' | 'unknown' }
export interface Transaction {
  id: string; revision: number; sessionId: string; generation: number;
  source: { deviceSerial: string; pid: number; requestTid?: number; responseTid?: number; tag: string; format: Format; library: 'unknown' | 'ktor' };
  method?: string; url?: string; responseUrl?: string;
  timestamp: { rawDevice: string; receivedAtMs: number };
  responseTimestamp?: { rawDevice: string; receivedAtMs: number };
  request?: Message; response?: Message & { statusCode: number; statusText?: string };
  outcome: 'pending' | 'response-observed' | 'transport-failed' | 'unknown';
  capture: 'open' | 'closed' | 'incomplete';
  correlation: { confidence: 'heuristic' | 'ambiguous' | 'unmatched'; reason: string; candidateIds?: string[] };
  timing?: { headersMs?: number; totalMs?: number; source: 'logged' };
  failure?: string; warnings: string[];
}
export interface Summary {
  id: string; revision: number; method?: string; url?: string; status?: number;
  duration?: number; timestamp: string; receivedAt: number; format: Format;
  quality: Transaction['correlation']['confidence']; capture: Transaction['capture'];
  outcome: Transaction['outcome']; warnings: number;
}
export interface Filters { search: string; method: string; status: string; format: '' | Format; quality: '' | 'incomplete' | 'ambiguous' | 'unmatched' }
export const defaultFilters: Filters = { search: '', method: '', status: '', format: '', quality: '' };
export interface Device { serial: string; state: string; model: string }
export interface Stats { retained: number; bytes: number; evicted: number; truncated: number; dropped: number; lines: number }
export interface CaptureState { phase: 'idle' | 'starting' | 'capturing' | 'stopped' | 'error'; mode: 'live' | 'demo'; message: string; serial: string; generation: number; stats: Stats }
export const emptyStats: Stats = { retained: 0, bytes: 0, evicted: 0, truncated: 0, dropped: 0, lines: 0 };
export interface StartOptions { serial: string; pid?: number; tags?: string[] }
export interface Settings { adbPath: string }
