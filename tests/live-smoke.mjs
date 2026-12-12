import { _electron as electron } from '@playwright/test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({ args: ['out/main/index.js'], env });
try {
  const page = await app.firstWindow(); await page.getByRole('heading', { name: /Network activity/ }).waitFor();
  const result = await page.evaluate(async () => {
    const devices = await window.lens.devices(); const device = devices.find(d => d.state === 'device');
    if (!device) return { available: false };
    const states = []; const batches = [];
    const off = window.lens.onEvent(e => { if (e.type === 'state') states.push(e.state); if (e.type === 'batch') batches.push(e.rows.length); });
    await window.lens.demo();
    const starting = window.lens.start({ serial: device.serial });
    const stopping = window.lens.stop();
    await Promise.all([starting, stopping]);
    const cancellationPreservedHistory = states.at(-1)?.stats.retained === 36;
    await window.lens.start({ serial: device.serial });
    await new Promise(resolve => setTimeout(resolve, 2500));
    await window.lens.stop(); off();
    return { available: true, model: device.model, cancellationPreservedHistory, phases: states.map(s => s.phase), finalStats: states.at(-1)?.stats, rowUpdates: batches.reduce((a,b) => a+b, 0) };
  });
  assert.equal(result.available, true, 'No authorized device');
  assert.ok(result.phases.includes('capturing')); assert.equal(result.phases.at(-1), 'stopped');
  assert.equal(result.cancellationPreservedHistory, true); assert.ok(result.finalStats.lines > 0, 'No logcat records were parsed');
  writeFileSync('artifacts/live-smoke.json', JSON.stringify(result, null, 2)); console.log(JSON.stringify(result));
} finally { await app.close(); }
