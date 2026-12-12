import { describe, expect, it, vi } from 'vitest';
import { CaptureEngine } from '../src/capture/engine';
const line = (text: string, tid = 101, tag = 'OkHttp') => `12-03 10:20:30.123  100  ${tid} I ${tag}: ${text}\n`;
function run(lines: string[], options = {}) { const e = new CaptureEngine(options); e.feed(Buffer.from(lines.join(''))); return e; }
const req = (url = 'https://api.test/orders', tid = 101) => [line(`--> POST ${url}`, tid), line('Content-Type: application/json', tid), line('', tid), line('{"name":"Cairo"}', tid), line('--> END POST (16-byte body)', tid)];
const res = (url = 'https://api.test/orders', tid = 101) => [line(`<-- 201 Created ${url} (148ms)`, tid), line('Set-Cookie: a=1', tid), line('Set-Cookie: b=2', tid), line('', tid), line('{', tid), line('  "id": 42', tid), line('}', tid), line('<-- END HTTP (200ms, 14-byte body)', tid)];
describe('HTTP reconstruction', () => {
  it('rejects unrelated logcat noise', () => expect(run([line('render completed'), line('https://api.test is configured')]).list()).toEqual([]));
  it('parses year and UTC timezone metadata emitted by live logcat', () => {
    const [t] = run([...req(), ...res()].map(s => s.replace('12-03 10:20:30.123', '2026-12-03 08:20:30.123 +0000'))).list();
    expect(t?.response?.statusCode).toBe(201);
    expect(t?.timestamp.rawDevice).toBe('2026-12-03 08:20:30.123 +0000');
  });
  it('assembles request/response, multiline JSON, duplicate headers and distinct timings', () => {
    const [t] = run([...req(), ...res()]).list();
    expect(t?.method).toBe('POST'); expect(t?.response?.statusCode).toBe(201);
    expect(JSON.parse(t.response!.body.raw)).toEqual({ id: 42 });
    expect(t.response?.headers).toEqual([{ name: 'Set-Cookie', value: 'a=1' }, { name: 'Set-Cookie', value: 'b=2' }]);
    expect(t.timing).toEqual({ headersMs: 148, totalMs: 200, source: 'logged' });
  });
  it('does not FIFO-match concurrent identical URLs', () => {
    const rows = run([...req(undefined, 101), ...req(undefined, 102), ...res(undefined, 102)]).list();
    expect(rows).toHaveLength(3); expect(rows.filter(t => t.response)).toHaveLength(1);
    expect(rows.find(t => t.response)?.request).toBeUndefined(); expect(rows.every(t => t.correlation.confidence === 'ambiguous')).toBe(true);
  });
  it('does not resolve prior ambiguity when another candidate expires', () => {
    vi.useFakeTimers(); vi.setSystemTime(1000000);
    try {
      const e = run(req(undefined, 101)); vi.advanceTimersByTime(1000); e.feed(Buffer.from(req(undefined, 102).join('')));
      e.feed(Buffer.from(res(undefined, 101).join(''))); e.tick(1120500);
      e.feed(Buffer.from(res(undefined, 102).join('')));
      expect(e.list().filter(t => t.request && t.response)).toHaveLength(0);
      expect(e.list().filter(t => t.response).every(t => t.correlation.confidence === 'ambiguous')).toBe(true);
    } finally { vi.useRealTimers(); }
  });
  it('retains ambiguity on a transport failure with multiple candidates', () => {
    const e = run([...req(undefined, 101), ...req(undefined, 102), line('<-- HTTP FAILED: disconnected https://api.test/orders (2ms)')]);
    expect(e.list().find(t => t.failure)?.correlation.confidence).toBe('ambiguous');
  });
  it('does not revise a truncated body for every ignored continuation', () => {
    const e = run([...req(), line('<-- 200 https://api.test/orders (2ms)'), line(''), line('1234567890123456789')], { maxBody: 8 });
    const revision = e.list()[0].revision; e.feed(Buffer.from(line('ignored body content')));
    expect(e.list()[0].revision).toBe(revision);
  });
  it('reassembles UTF-8 and lines split at every transport byte', () => {
    const e = new CaptureEngine(); const b = Buffer.from([...req(), ...res()].join('').replace('Cairo', 'القاهرة 🌍'));
    for (const byte of b) e.feed(Buffer.from([byte]));
    expect(e.list()[0]?.request?.body.raw).toContain('القاهرة 🌍');
  });
  it('supports Ktor default response on a different thread', () => {
    const k = (s: string, tid = 1) => line(s, tid, 'HttpClient');
    const [t] = run([k('REQUEST: https://api.test/me'), k('METHOD: GET'), k('COMMON HEADERS'), k('-> Accept: application/json'), k('RESPONSE: 200 OK', 2), k('METHOD: GET', 2), k('FROM: https://api.test/me', 2), k('BODY START', 2), k('{"name":"Ada"}', 2), k('BODY END', 2)]).list();
    expect(t?.response?.statusCode).toBe(200); expect(t?.request?.headers[0]?.name).toBe('Accept'); expect(t?.response?.body.raw).toBe('{"name":"Ada"}');
  });
  it('distinguishes omitted and unlogged bodies', () => {
    const [t] = run([line('--> GET https://api.test/image'), line('--> END GET'), line('<-- 200 https://api.test/image (3ms)'), line('<-- END HTTP (binary 500-byte body omitted)')]).list();
    expect(t?.request?.body.state).toBe('unknown'); expect(t?.response?.body.state).toBe('omitted');
  });
  it('records transport failures without inventing HTTP status', () => {
    const [t] = run([...req(), line('<-- HTTP FAILED: java.io.IOException: disconnected')]).list();
    expect(t?.outcome).toBe('transport-failed'); expect(t?.response).toBeUndefined();
  });
  it('caps body storage and marks truncation', () => {
    const [t] = run([...req(), ...res()], { maxBody: 8 }).list();
    expect(t?.request?.body.state).toBe('truncated'); expect(Buffer.byteLength(t.request!.body.raw)).toBeLessThanOrEqual(8);
  });
  it('bounds retained transaction count', () => {
    const e = run(Array.from({ length: 10 }, (_, i) => req(`https://api.test/${i}`)).flat(), { maxTransactions: 3 });
    expect(e.list()).toHaveLength(3);
  });
  it('evicts expired history before newly completed requests', () => {
    const e = run([...req('https://api.test/old1'), ...req('https://api.test/old2'), ...req('https://api.test/old3')], { maxTransactions: 3 });
    e.tick(Date.now() + 121000);
    for (let i = 0; i < 3; i++) e.feed(Buffer.from([...req(`https://api.test/new${i}`), ...res(`https://api.test/new${i}`)].join('')));
    expect(e.list().every(t => t.url?.includes('/new'))).toBe(true);
  });
  it('clear prevents later response from attaching to an old request', () => {
    const e = run(req()); e.clear(); e.feed(Buffer.from(res().join('')));
    expect(e.list()).toHaveLength(1); expect(e.list()[0]?.request).toBeUndefined();
  });
  it('marks unfinished capture incomplete without inventing a network error', () => {
    const e = run(req()); e.finish(); expect(e.list()[0]?.capture).toBe('incomplete'); expect(e.list()[0]?.outcome).toBe('pending');
  });
  it('accepts a Ktor response boundary after a header-only request on the same thread', () => {
    const k = (s: string) => line(s, 1, 'HttpClient');
    const [t] = run([k('REQUEST: https://api.test/me'), k('METHOD: GET'), k('COMMON HEADERS'), k('-> Accept: application/json'), k('RESPONSE: 200 OK'), k('FROM: https://api.test/me'), k('BODY START'), k('{"ok":true}'), k('BODY END')]).list();
    expect(t.capture).toBe('closed'); expect(t.warnings).toEqual([]);
  });
  it('keeps header truncation visible even after an end marker', () => {
    const [t] = run([line('--> GET https://api.test/me'), ...Array.from({ length: 260 }, (_, i) => line(`X-${i}: value`)), line('--> END GET')]).list();
    expect(t.request?.headersCompleteness).toBe('partial');
  });
});
