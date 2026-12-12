import { contextBridge, ipcRenderer } from 'electron';
import type { Api, AppEvent, Command } from '../shared/contracts';
const invoke = (command: Command) => ipcRenderer.invoke('lens:command', command);
const api: Api = {
  copyText: text => ipcRenderer.invoke('lens:copy', text),
  devices: () => invoke({ type: 'devices' }), settings: () => ipcRenderer.invoke('lens:settings'), chooseAdb: () => ipcRenderer.invoke('lens:choose-adb'),
  start: options => invoke({ type: 'start', options }), stop: () => invoke({ type: 'stop' }), clear: () => invoke({ type: 'clear' }), demo: () => invoke({ type: 'demo' }), sync: () => invoke({ type: 'sync' }),
  filters: filters => invoke({ type: 'filters', filters }), ack: seq => { void invoke({ type: 'ack', seq }).catch(() => {}); },
  detail: (id, offset, generation, revision) => invoke({ type: 'detail', id, offset, generation, revision }),
  onEvent: listener => { const handler = (_: unknown, event: AppEvent) => listener(event); ipcRenderer.on('lens:event', handler); return () => ipcRenderer.removeListener('lens:event', handler); }
};
contextBridge.exposeInMainWorld('lens', api);
