import { expect, it } from 'vitest';
import { commandSchema } from '../src/shared/contracts';
import { parseDevices, captureArgs, runAdb } from '../src/capture/adb';
it('parses ready and unauthorized devices without treating banners as devices', () => {
  expect(parseDevices('List of devices attached\r\nemulator-5554 device product:sdk model:Pixel_9 device:emu\r\nABC unauthorized\r\n* daemon started successfully *\r\n')).toEqual([
    { serial: 'emulator-5554', state: 'device', model: 'Pixel 9' }, { serial: 'ABC', state: 'unauthorized', model: 'Android device' }
  ]);
});
it('can capture help written on stderr by Android logcat', async () => {
  expect(await runAdb(process.execPath, ['-e', "process.stderr.write('logcat -T count UTC year --pid')"], 5000, true)).toContain('-T');
});
it('bounds command output and terminates a stalled subprocess', async () => {
  await expect(runAdb(process.execPath, ['-e', "process.stdout.write('x'.repeat(300000))"])).rejects.toThrow('limit');
  await expect(runAdb(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], 100)).rejects.toThrow('timed out');
});
it('aborts a pending ADB probe when capture startup is canceled', async () => {
  const controller = new AbortController();
  const pending = runAdb(process.execPath, ['-e', 'setTimeout(() => {}, 500)'], 5000, false, controller.signal);
  setTimeout(() => controller.abort(), 20);
  await expect(pending).rejects.toThrow(/abort/i);
});
it('uses argv and restricts capture without shell interpolation', () => {
  expect(captureArgs({ serial: 'emulator-5554', pid: 123 }, false)).toEqual(['-s', 'emulator-5554', 'logcat', '-v', 'threadtime', '-T', '1000', '--pid=123']);
});
it('rejects shell-like serials, invalid PIDs, and arbitrary status filters', () => {
  expect(commandSchema.safeParse({ type: 'start', options: { serial: 'a & calc' } }).success).toBe(false);
  expect(commandSchema.safeParse({ type: 'start', options: { serial: 'a', pid: -1 } }).success).toBe(false);
  expect(commandSchema.safeParse({ type: 'filters', filters: { search: '', method: '', status: '(.*)+', format: '', quality: '' } }).success).toBe(false);
});
