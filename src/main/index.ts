import { app, BrowserWindow, clipboard, dialog, ipcMain, net, protocol, session } from 'electron';
import { Worker } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, sep } from 'node:path';
import { commandSchema } from '../shared/contracts';
import { readSettings, saveSettings } from './settings';
import { emptyStats } from '../shared/model';
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
let window: BrowserWindow | undefined; let worker: Worker | undefined; let childPid: number | undefined; let quitting = false;
let nextId = 0; const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>();
const root = fileURLToPath(new URL('../renderer/', import.meta.url));
const devUrl = process.env.ELECTRON_RENDERER_URL;
const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'";
function trusted(url: string) { try { return devUrl ? new URL(url).origin === new URL(devUrl).origin : url.startsWith('app://logcat-studio/'); } catch { return false; } }
function ask(command: unknown): Promise<unknown> {
  if (!worker) return Promise.reject(new Error('Capture worker is unavailable. Restart LogCat Studio.'));
  if (pending.size >= 32) return Promise.reject(new Error('Too many pending operations. Please try again.'));
  return new Promise((resolvePromise, reject) => {
    const id = ++nextId; const timer = setTimeout(() => { pending.delete(id); reject(new Error('The operation timed out. Check the device connection.')); }, 25_000);
    pending.set(id, { resolve: resolvePromise, reject, timer }); worker!.postMessage({ id, command });
  });
}
function failWorker(error: Error) {
  for (const p of pending.values()) { clearTimeout(p.timer); p.reject(error); } pending.clear();
  if (childPid) { try { process.kill(childPid); } catch {} childPid = undefined; }
  if (window && !window.isDestroyed()) window.webContents.send('lens:event', { type: 'state', state: { phase: 'error', mode: 'live', message: error.message, serial: '', generation: 0, stats: emptyStats } });
}
app.whenReady().then(async () => {
  protocol.handle('app', async request => {
    const url = new URL(request.url); if (url.hostname !== 'logcat-studio') return new Response('Forbidden', { status: 403 });
    let target: string;
    try { target = resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)); } catch { return new Response('Bad request', { status: 400 }); }
    if (!target.startsWith(resolve(root) + sep)) return new Response('Forbidden', { status: 403 });
    const response = await net.fetch(pathToFileURL(target).href); const headers = new Headers(response.headers); headers.set('Content-Security-Policy', csp);
    return new Response(response.body, { status: response.status, headers });
  });
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  worker = new Worker(new URL('./worker.js', import.meta.url), { workerData: readSettings() });
  worker.on('message', msg => {
    if ('childPid' in msg) { childPid = msg.childPid ?? undefined; return; }
    if (msg.event) { if (window && !window.isDestroyed()) window.webContents.send('lens:event', msg.event); return; }
    const p = pending.get(msg.id); if (!p) return; clearTimeout(p.timer); pending.delete(msg.id);
    if (msg.error) p.reject(new Error(msg.error)); else p.resolve(msg.result);
  });
  worker.on('error', error => failWorker(error instanceof Error ? error : new Error(String(error))));
  worker.on('exit', code => { worker = undefined; if (!quitting) failWorker(new Error(`Capture worker exited (${code}). Restart LogCat Studio.`)); });
  window = new BrowserWindow({ width: 1440, height: 900, minWidth: 960, minHeight: 640, backgroundColor: '#0c1017', title: 'LogCat Studio', autoHideMenuBar: true,
    webPreferences: { preload: fileURLToPath(new URL('../preload/index.cjs', import.meta.url)), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => { if (!trusted(url)) event.preventDefault(); });
  ipcMain.handle('lens:command', (event, input) => {
    if (event.sender !== window?.webContents || event.senderFrame !== event.sender.mainFrame || !trusted(event.senderFrame.url)) throw new Error('Untrusted sender');
    return ask(commandSchema.parse(input));
  });
  ipcMain.handle('lens:copy', (event, text: unknown) => {
    if (event.sender !== window?.webContents || event.senderFrame !== event.sender.mainFrame || !trusted(event.senderFrame.url)) throw new Error('Untrusted sender');
    if (typeof text !== 'string' || Buffer.byteLength(text) > 4 * 1024 * 1024) throw new Error('Clipboard text exceeds its limit');
    clipboard.writeText(text);
  });
  ipcMain.handle('lens:settings', (event) => { if (event.sender !== window?.webContents || !event.senderFrame || !trusted(event.senderFrame.url)) throw new Error('Untrusted sender'); return readSettings(); });
  ipcMain.handle('lens:choose-adb', async event => {
    if (event.sender !== window?.webContents || event.senderFrame !== event.sender.mainFrame || !trusted(event.senderFrame.url)) throw new Error('Untrusted sender');
    const result = await dialog.showOpenDialog(window!, { title: 'Choose Android Debug Bridge', properties: ['openFile'], filters: [{ name: 'ADB executable', extensions: process.platform === 'win32' ? ['exe'] : ['*'] }] });
    if (!result.canceled && result.filePaths[0]) { const settings = { adbPath: result.filePaths[0] }; saveSettings(settings); worker?.postMessage({ adbPath: settings.adbPath }); }
    return readSettings();
  });
  if (devUrl) await window.loadURL(devUrl); else await window.loadURL('app://logcat-studio/index.html');
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', event => {
  if (quitting) return; event.preventDefault(); quitting = true;
  const finish = () => { if (childPid) { try { process.kill(childPid); } catch {} } void worker?.terminate(); app.quit(); };
  if (!worker) { finish(); return; }
  const timeout = setTimeout(finish, 2000);
  worker.on('message', msg => { if (msg.shutdown) { clearTimeout(timeout); finish(); } }); worker.postMessage({ shutdown: true });
});
