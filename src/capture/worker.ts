import { parentPort, workerData } from 'node:worker_threads';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { commandSchema, type AppEvent, type Command, type DetailPart } from '../shared/contracts';
import { defaultFilters, type CaptureState } from '../shared/model';
import { CaptureEngine } from './engine';
import { Publisher } from './publisher';
import { summary } from './store';
import { adbError, captureArgs, parseDevices, resolveAdb, runAdb, spawnCapture } from './adb';
import { demoLog } from './demo';

const port = parentPort!;
let engine = new CaptureEngine(); let generation = 0; let query = 0; let filters = { ...defaultFilters };
let child: ChildProcessWithoutNullStreams | undefined; let stopping = false; let operation = Promise.resolve(); let adbPath = String(workerData?.adbPath ?? '');
let starting: AbortController | undefined;
let state: CaptureState = { phase: 'idle', mode: 'live', message: 'Ready to connect', serial: '', generation, stats: engine.store.stats };
const send = (event: AppEvent) => port.postMessage({ event });
const publisher = new Publisher(send);
function publishState() { state = { ...state, generation, stats: { ...engine.store.stats } }; send({ type: 'state', state }); }
function update() { publisher.update(engine.list(filters).map(summary), engine.store.stats); publisher.pump(); }
function reset(serial: string, options = {}) {
  engine = new CaptureEngine({ serial, generation: ++generation, ...options }); publisher.reset(generation, ++query);
}
async function stop() {
  const current = child; stopping = true;
  if (current) await new Promise<void>(resolve => {
    const timer = setTimeout(() => { current.kill('SIGKILL'); resolve(); }, 1500);
    current.once('close', () => { clearTimeout(timer); resolve(); }); current.kill();
  });
  child = undefined; stopping = false; engine.finish(); state.phase = 'stopped'; state.message = 'Capture stopped · history retained'; update(); publishState();
}
async function command(c: Command): Promise<unknown> {
  const path = resolveAdb(adbPath);
  switch (c.type) {
    case 'devices': return parseDevices(await runAdb(path, ['devices', '-l']));
    case 'sync': publisher.reset(generation, ++query); update(); publishState(); return;
    case 'filters': filters = c.filters; publisher.reset(generation, ++query); update(); return;
    case 'ack': publisher.ack(c.seq); publisher.pump(); return;
    case 'clear': engine.clear(); generation++; publisher.reset(generation, ++query); update(); publishState(); return;
    case 'stop': return stop();
    case 'demo':
      await stop(); reset('demo'); engine.feed(demoLog()); engine.finish('Demo ended');
      state = { ...state, phase: 'stopped', mode: 'demo', serial: 'demo', message: 'Demo capture · synthetic traffic' }; update(); publishState(); return;
    case 'detail': {
      if (c.generation !== generation) return { chunk: '', done: true, revision: 0, missing: true } satisfies DetailPart;
      const row = engine.store.get(c.id);
      if (!row) return { chunk: '', done: true, revision: 0, missing: true } satisfies DetailPart;
      if (c.revision !== undefined && c.revision !== row.revision) return { chunk: '', done: true, revision: row.revision, changed: true } satisfies DetailPart;
      const text = JSON.stringify(row); // One selected body, capped by capture limits.
      return { chunk: text.slice(c.offset, c.offset + 24_000), done: c.offset + 24_000 >= text.length, revision: row.revision } satisfies DetailPart;
    }
    case 'start': {
      if (child) throw new Error('Stop the current capture before starting another.');
      const controller = new AbortController(); starting = controller;
      state = { ...state, phase: 'starting', message: 'Checking device…' }; publishState();
      try {
        await runAdb(path, ['version'], 5000, false, controller.signal);
        const devices = parseDevices(await runAdb(path, ['devices', '-l'], 5000, false, controller.signal));
        const device = devices.find(d => d.serial === c.options.serial);
        if (!device) throw new Error('The selected device is no longer connected. Refresh devices.');
        if (device.state !== 'device') throw new Error(device.state === 'unauthorized' ? 'Unlock the Android device and accept the USB debugging authorization, then refresh.' : `Device is ${device.state}. Reconnect it and refresh.`);
        const help = await runAdb(path, ['-s', c.options.serial, 'logcat', '--help'], 5000, true, controller.signal);
        if (!help.includes('-T')) throw new Error('This device does not support bounded logcat tail capture (-T). Update Android Platform-Tools/device software.');
        if (c.options.pid && !help.includes('--pid')) throw new Error('This device does not support a PID filter. Clear the PID field.');
        const next = await spawnCapture(path, captureArgs(c.options, help.includes('UTC') && help.includes('year')), controller.signal);
        if (controller.signal.aborted) { next.kill(); throw new Error('Capture start aborted'); }
        child = next; port.postMessage({ childPid: next.pid }); reset(c.options.serial, c.options);
        state = { ...state, mode: 'live', phase: 'capturing', serial: c.options.serial, message: 'Capturing HTTP logs' }; let stderr = '';
        next.stdout.on('data', (buffer: Buffer) => { if (child === next) engine.feed(buffer); });
        next.stderr.on('data', (buffer: Buffer) => { stderr = (stderr + buffer.toString()).slice(-4096); });
        next.on('error', error => { if (child === next) { state.phase = 'error'; state.message = adbError(error); publishState(); } });
        next.on('close', code => {
          port.postMessage({ childPid: null }); if (child !== next || stopping) return; child = undefined;
          engine.finish('Device disconnected or logcat stopped'); state.phase = 'error'; state.message = stderr.trim() || `Logcat stopped (exit ${code ?? 'unknown'}). Check the device and start a new capture.`; update(); publishState();
        });
        update(); publishState(); return;
      } catch (error) {
        if (controller.signal.aborted) { state.phase = 'stopped'; state.message = 'Capture start canceled; previous history retained'; publishState(); return; }
        state.phase = 'error'; state.message = adbError(error); publishState(); throw new Error(state.message);
      } finally { if (starting === controller) starting = undefined; }
    }
  }
}
port.on('message', (msg: { id: number; command?: unknown; adbPath?: string; shutdown?: boolean }) => {
  if (msg.shutdown || (msg.command as { type?: string })?.type === 'stop') starting?.abort();
  if (msg.adbPath !== undefined) { adbPath = msg.adbPath; return; }
  const execute = async () => {
    try { if (msg.shutdown) { await stop(); port.postMessage({ shutdown: true }); return; }
      const c = commandSchema.parse(msg.command); const result = await command(c); port.postMessage({ id: msg.id, result });
    } catch (error) { port.postMessage({ id: msg.id, error: error instanceof Error ? error.message : 'Capture operation failed' }); }
  };
  // Acknowledgements and reads must not wait behind device discovery.
  const type = (msg.command as { type?: string })?.type;
  if (['ack', 'detail', 'sync', 'filters'].includes(type ?? '')) void execute();
  else operation = operation.then(execute);
});
setInterval(() => { engine.tick(); update(); }, 100).unref();
setInterval(publishState, 1000).unref();
