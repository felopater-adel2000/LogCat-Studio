import { performance } from 'node:perf_hooks';
import { mkdirSync, writeFileSync } from 'node:fs';
import { CaptureEngine } from '../src/capture/engine';
const engine = new CaptureEngine(); const start = performance.now(); const intervals: number[] = [];
// 300,000 lines, equivalent to 60 seconds at 5,000 lines/sec, fed faster than real time.
for (let batch = 0; batch < 300; batch++) {
  const lines: string[] = [];
  for (let n = 0; n < 100; n++) {
    const id = batch * 100 + n; const prefix = '12-03 10:00:00.000 100 101 I OkHttp: ';
    for (const text of [`--> GET https://api.test/${id}`, '--> END GET', `<-- 200 https://api.test/${id} (12ms)`, 'Content-Type: application/json', '', '{"value":42}', '<-- END HTTP (20ms, 12-byte body)']) lines.push(prefix + text + '\n');
    for (let i = 0; i < 3; i++) lines.push('12-03 10:00:00.000 999 888 D Render: noise\n');
  }
  const t = performance.now(); engine.feed(Buffer.from(lines.join(''))); intervals.push(performance.now() - t);
}
engine.finish(); const elapsedMs = performance.now() - start;
if (engine.list().length > 5000 || engine.store.stats.bytes > 64 * 1024 * 1024) throw new Error('Retention bound exceeded');
const sorted = intervals.sort((a,b) => a-b);
const multiline = [2000, 4000, 8000, 32000].map(count => {
  const parser = new CaptureEngine(); const prefix = '12-03 10:00:00.000 100 101 I OkHttp: ';
  const content = ['--> POST https://api.test/large', '', ...Array(count).fill('1234567890'), '--> END POST'].map(s => prefix + s + '\n').join('');
  const t = performance.now(); parser.feed(Buffer.from(content));
  return { lines: count, ms: Math.round(performance.now() - t), capturedBytes: parser.list()[0].request!.body.capturedBytes, state: parser.list()[0].request!.body.state };
});
const report = { inputLines: 300000, elapsedMs: Math.round(elapsedMs), linesPerSecond: Math.round(300000 / elapsedMs * 1000), p95ThousandLineBatchMs: Math.round(sorted[Math.floor(sorted.length * .95)]), stats: engine.store.stats, multiline, memory: process.memoryUsage(), scope: 'Accelerated parser replay; not live ADB or end-to-end UI latency' };
mkdirSync('artifacts', { recursive: true }); writeFileSync('artifacts/benchmark.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2));
