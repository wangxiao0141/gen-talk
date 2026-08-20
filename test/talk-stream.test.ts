import { afterEach, describe, expect, it, vi } from 'vitest';

import { createTalkEventResponse } from '@/src/server/talk-stream';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('talk event stream', () => {
  it('serializes events, completion and streaming headers in one shared channel', async () => {
    const response = createTalkEventResponse('test stream', async (stream) => {
      stream.send({ type: 'beat', plan: '推进冲突', produced: 2, target: 2 });
      stream.finish('complete');
    });

    const events = (await response.text())
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as unknown);

    expect(response.headers.get('content-type')).toContain('application/x-ndjson');
    expect(events).toEqual([
      { type: 'beat', plan: '推进冲突', produced: 2, target: 2 },
      { type: 'done', reason: 'complete' },
    ]);
  });

  it('redacts an unexpected production error and closes the response', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = createTalkEventResponse('test stream', async () => {
      throw new Error('upstream secret detail');
    });
    const body = await response.text();

    expect(body).toContain('请求处理失败');
    expect(body).not.toContain('secret');
  });
});
