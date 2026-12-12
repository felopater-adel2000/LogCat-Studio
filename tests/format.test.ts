import { expect, it } from 'vitest';
import { formatJson } from '../src/renderer/src/format';
it('formats valid objects and scalar JSON', () => {
  expect(formatJson('{"name":"Ada","items":[1,2]}').text).toBe('{\n  "name": "Ada",\n  "items": [\n    1,\n    2\n  ]\n}');
  expect(formatJson('false').json).toBe(true);
});
it('preserves invalid JSON and HTML as literal captured text', () => {
  expect(formatJson('{"partial":')).toMatchObject({ text: '{"partial":', json: false });
  expect(formatJson('<script>alert(1)</script>').text).toBe('<script>alert(1)</script>');
});
it('bounds expanded pretty output', () => {
  const raw = JSON.stringify(Array.from({ length: 120000 }, () => [1]));
  expect(formatJson(raw).note).toContain('limit');
});
it('preserves large numeric tokens, duplicate keys and escaped string spelling', () => {
  const output = formatJson('{"id":9007199254740993,"x":1,"x":2,"s":"\\u0061","n":1e+30}');
  expect(output.text).toContain('9007199254740993'); expect(output.text).toContain('"x": 1'); expect(output.text).toContain('"x": 2');
  expect(output.text).toContain('"\\u0061"'); expect(output.text).toContain('1e+30');
});
it('stops deeply nested pretty expansion before exceeding the cap', () => {
  const raw = '['.repeat(5000) + '0' + ']'.repeat(5000);
  expect(formatJson(raw)).toMatchObject({ text: raw, json: false });
});
