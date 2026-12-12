import { StringDecoder } from 'node:string_decoder';
import { LIMITS } from '../shared/limits';
export interface LogRecord { timestamp: string; pid: number; tid: number; tag: string; text: string }
export class LogFramer {
  private decoder = new StringDecoder('utf8');
  private pending = '';
  private skipping = false;
  private previous?: Omit<LogRecord, 'text'>;
  constructor(private emit: (record: LogRecord) => void, private loss: () => void) {}
  feed(buffer: Buffer) {
    const text = this.decoder.write(buffer);
    let start = 0;
    for (let i = 0; i < text.length; i++) {
      if (text[i] !== '\n') continue;
      const segment = text.slice(start, i); start = i + 1;
      if (!this.skipping) {
        this.pending += segment;
        if (Buffer.byteLength(this.pending) <= LIMITS.line) this.line(this.pending.replace(/\r$/, ''));
        else this.loss();
      }
      this.pending = ''; this.skipping = false;
    }
    if (!this.skipping) {
      this.pending += text.slice(start);
      if (Buffer.byteLength(this.pending) > LIMITS.line) { this.pending = ''; this.skipping = true; this.previous = undefined; this.loss(); }
    }
  }
  finish() { this.pending += this.decoder.end(); if (this.pending && !this.skipping) this.line(this.pending); this.pending = ''; }
  private line(line: string) {
    const m = /^((?:\d{4}-)?\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d+(?:\s+[+-]\d{4})?)\s+(\d+)\s+(\d+)\s+[VDIWEFAS]\s+(.+?): ?(.*)$/.exec(line);
    if (m) {
      this.previous = { timestamp: m[1], pid: Number(m[2]), tid: Number(m[3]), tag: m[4].trim().slice(0, 128) };
      this.emit({ ...this.previous, text: m[5] });
    } else if (line.startsWith('---------') || /^(?:\d{4}-)?\d{2}-\d{2}\s+\d/.test(line)) this.previous = undefined;
    else if (this.previous) this.emit({ ...this.previous, text: line });
  }
}
