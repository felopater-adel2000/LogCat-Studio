import { app } from 'electron';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
const schema = z.object({ adbPath: z.string().max(4096) });
export function readSettings() { try { return schema.parse(JSON.parse(readFileSync(join(app.getPath('userData'), 'settings.json'), 'utf8'))); } catch { return { adbPath: '' }; } }
export function saveSettings(settings: { adbPath: string }) { mkdirSync(app.getPath('userData'), { recursive: true }); writeFileSync(join(app.getPath('userData'), 'settings.json'), JSON.stringify(schema.parse(settings)), 'utf8'); }
