import { describe, expect, it } from 'vitest';

import {
  PayloadTooLargeError,
  isLoopbackRequest,
  publicErrorMessage,
  readJsonBody,
} from '@/src/server/http';

describe('server HTTP boundary', () => {
  it.each([
    'http://127.0.0.1:3000/api/talk',
    'http://localhost:3000/api/talk',
    'http://[::1]/api/talk',
  ])('accepts the loopback URL %s', (url) => {
    expect(isLoopbackRequest(new Request(url))).toBe(true);
  });

  it('rejects a non-loopback URL', () => {
    expect(isLoopbackRequest(new Request('https://example.com/api/talk'))).toBe(false);
  });

  it('rejects both declared and actual oversized payloads', async () => {
    await expect(
      readJsonBody(
        new Request('http://localhost/api/talk', {
          body: '{}',
          headers: { 'content-length': '101', 'content-type': 'application/json' },
          method: 'POST',
        }),
        100,
      ),
    ).rejects.toBeInstanceOf(PayloadTooLargeError);

    await expect(
      readJsonBody(
        new Request('http://localhost/api/talk', {
          body: JSON.stringify({ value: '中文内容' }),
          headers: { 'content-type': 'application/json' },
          method: 'POST',
        }),
        10,
      ),
    ).rejects.toBeInstanceOf(PayloadTooLargeError);
  });

  it('parses valid JSON and rejects malformed JSON', async () => {
    await expect(
      readJsonBody(
        new Request('http://localhost/api/talk', {
          body: '{"ok":true}',
          headers: { 'content-type': 'application/json' },
          method: 'POST',
        }),
      ),
    ).resolves.toEqual({ ok: true });

    await expect(
      readJsonBody(
        new Request('http://localhost/api/talk', {
          body: '{',
          headers: { 'content-type': 'application/json' },
          method: 'POST',
        }),
      ),
    ).rejects.toThrow(/请求体不是合法 JSON/);
  });

  it('keeps details in development and redacts them in production', () => {
    const error = new Error('upstream secret detail');
    expect(publicErrorMessage(error, 'development')).toContain('upstream secret detail');
    expect(publicErrorMessage(error, 'production')).not.toContain('secret');
  });
});
