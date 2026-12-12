import { formatJson } from './format';
self.onmessage = (event: MessageEvent<{ id: number; raw: string }>) => self.postMessage({ id: event.data.id, ...formatJson(event.data.raw) });
