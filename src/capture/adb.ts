import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Device, StartOptions } from '../shared/model';
export function parseDevices(text: string): Device[] {
  return text.split(/\r?\n/).flatMap(line => {
    const m = /^(\S+)\s+(device|offline|unauthorized|recovery|sideload|bootloader)\b(.*)/.exec(line);
    return m ? [{ serial: m[1], state: m[2], model: (/\bmodel:(\S+)/.exec(m[3])?.[1] ?? 'Android device').replace(/_/g, ' ') }] : [];
  });
}
export function captureArgs(options: StartOptions, extended: boolean): string[] {
  return ['-s', options.serial, 'logcat', '-v', extended ? 'threadtime,year,UTC' : 'threadtime', '-T', '1000', ...(options.pid ? [`--pid=${options.pid}`] : [])];
}
export function resolveAdb(configured = '') {
  if (configured) return configured;
  for (const root of [process.env.ANDROID_SDK_ROOT, process.env.ANDROID_HOME, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Android', 'Sdk')]) {
    if (root) { const path = join(root, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'); if (existsSync(path)) return path; }
  }
  return process.platform === 'win32' ? 'adb.exe' : 'adb';
}
export function adbError(error: unknown) {
  return (error as NodeJS.ErrnoException)?.code === 'ENOENT' ? 'ADB was not found. Install Android SDK Platform-Tools, then choose adb.exe in Connection settings.' : error instanceof Error ? error.message : String(error);
}
export function runAdb(path: string, args: string[], timeout = 5000, captureStderr = false, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(path, args, { shell: false, windowsHide: true, signal });
    let stdout = '', stderr = '', settled = false;
    const finish = (error?: Error) => { if (settled) return; settled = true; clearTimeout(timer); if (error) { child.kill(); reject(error); } else resolve(stdout + (captureStderr ? stderr : '')); };
    const timer = setTimeout(() => finish(new Error('ADB command timed out. Check the device connection.')), timeout);
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', (s: string) => { stdout += s; if (Buffer.byteLength(stdout) > 256 * 1024) finish(new Error('ADB command output exceeded its limit.')); });
    child.stderr.on('data', (s: string) => { stderr = captureStderr ? stderr + s : (stderr + s).slice(-8192); if (Buffer.byteLength(stdout) + Buffer.byteLength(stderr) > 256 * 1024) finish(new Error('ADB command output exceeded its limit.')); });
    child.on('error', e => finish(new Error(adbError(e))));
    child.on('close', code => finish(code === 0 ? undefined : new Error(stderr.trim() || `ADB exited with code ${code}`)));
  });
}
export function spawnCapture(path: string, args: string[], signal?: AbortSignal): Promise<ChildProcessWithoutNullStreams> {
  return new Promise((resolve, reject) => {
    const child = spawn(path, args, { shell: false, windowsHide: true, signal });
    child.once('error', reject); child.once('spawn', () => resolve(child));
  });
}
