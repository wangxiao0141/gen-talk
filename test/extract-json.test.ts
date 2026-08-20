import { describe, expect, it } from 'vitest';

import { IncrementalJsonExtractor, coerceToJson } from '@/src/extract-json';

describe('JSON extraction contract', () => {
  it.each([
    ['plain object', '{"text":"ok"}', { text: 'ok' }],
    ['markdown fence', '```json\n{"text":"ok"}\n```', { text: 'ok' }],
    ['prose prefix', '下面是结果：\n{"text":"ok"}', { text: 'ok' }],
    ['literal newline in a string', '{"text":"第一行\n第二行"}', { text: '第一行\n第二行' }],
  ])('coerces %s', (_name, input, expected) => {
    expect(JSON.parse(coerceToJson(input))).toEqual(expected);
  });

  it('produces the same stream for multiple chunk sizes', () => {
    const input = '说明文字```json\n{"text":"含有 } 和 \\\" 引号"}\n```尾声';
    const expected = coerceToJson(input);

    for (const chunkSize of [1, 2, 7, input.length]) {
      const extractor = new IncrementalJsonExtractor();
      let output = '';
      for (let offset = 0; offset < input.length; offset += chunkSize) {
        output += extractor.push(input.slice(offset, offset + chunkSize));
      }
      expect(output).toBe(expected);
      expect(extractor.complete).toBe(true);
    }
  });

  it('does not pretend a truncated object is complete', () => {
    const extractor = new IncrementalJsonExtractor();
    extractor.push('{"text":"cut');
    expect(extractor.complete).toBe(false);
    expect(() => JSON.parse(coerceToJson('{"text":"cut'))).toThrow(/./);
  });
});
