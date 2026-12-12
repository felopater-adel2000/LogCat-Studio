export function formatJson(raw: string): { text: string; json: boolean; note?: string } {
  try {
    JSON.parse(raw); // Validate grammar only. Never serialize parsed values: that loses numeric precision and duplicate keys.
    const tokens = /"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}\[\],:]/g;
    const parts: string[] = []; const encoder = new TextEncoder(); const limit = 1024 * 1024;
    let bytes = 0, depth = 0, previous = '', match: RegExpExecArray | null;
    const write = (value: string) => { bytes += encoder.encode(value).length; if (bytes > limit) throw new Error('Pretty limit'); parts.push(value); };
    const newline = () => { if (bytes + 1 + depth * 2 > limit) throw new Error('Pretty limit'); write('\n' + '  '.repeat(depth)); };
    while ((match = tokens.exec(raw))) {
      const token = match[0];
      if (token === '{' || token === '[') {
        write(token); depth++; let next = tokens.lastIndex; while (/\s/.test(raw[next] ?? '') && next < raw.length) next++;
        if (raw[next] !== '}' && raw[next] !== ']') newline();
      } else if (token === '}' || token === ']') { depth--; if (previous !== '{' && previous !== '[') newline(); write(token); }
      else if (token === ',') { write(','); newline(); }
      else if (token === ':') write(': ');
      else write(token);
      previous = token;
    }
    return { text: parts.join(''), json: true };
  } catch (error) { return { text: raw, json: false, ...(error instanceof Error && error.message === 'Pretty limit' ? { note: 'Pretty output exceeds the display limit; showing raw text.' } : {}) }; }
}
