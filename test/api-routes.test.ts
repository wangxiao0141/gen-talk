import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { POST as postScreenplay } from '@/app/api/screenplay/route';
import { POST as postTalk } from '@/app/api/talk/route';
import { MAX_TALK_REQUEST_BYTES } from '@/src/talk-request';

const originalApiKey = process.env.AI_API_KEY;

const scene = {
  premise: '上线前夜，团队决定是否发布。',
  characters: [
    { id: 'product', name: '产品', persona: '着急上线', goal: '按时发布' },
    { id: 'qa', name: '测试', persona: '谨慎', goal: '阻止有缺陷的版本' },
  ],
};

function jsonRequest(path: string, body: unknown, headers?: HeadersInit): Request {
  const requestHeaders = new Headers(headers);
  requestHeaders.set('content-type', 'application/json');
  return new Request(`http://127.0.0.1:3000${path}`, {
    body: JSON.stringify(body),
    headers: requestHeaders,
    method: 'POST',
  });
}

beforeEach(() => {
  process.env.AI_API_KEY = 'test-key';
});

afterEach(() => {
  if (originalApiKey === undefined) delete process.env.AI_API_KEY;
  else process.env.AI_API_KEY = originalApiKey;
});

describe('generation route boundaries', () => {
  it('rejects invalid talk parameters before constructing a model', async () => {
    const response = await postTalk(
      jsonRequest('/api/talk', { scene, transcript: [], turns: 0, policy: 'director' }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: expect.stringMatching(/请求参数/),
    });
  });

  it('rejects invalid screenplay parameters before constructing a model', async () => {
    const response = await postScreenplay(
      jsonRequest('/api/screenplay', { scene, transcript: [], turns: 2, beatTarget: 99 }),
    );

    expect(response.status).toBe(400);
  });

  it('rejects a declared oversized request', async () => {
    const response = await postTalk(
      jsonRequest(
        '/api/talk',
        { scene, transcript: [], turns: 1, policy: 'director' },
        { 'content-length': String(MAX_TALK_REQUEST_BYTES + 1) },
      ),
    );

    expect(response.status).toBe(413);
  });

  it('rejects non-loopback requests', async () => {
    const response = await postTalk(
      new Request('https://example.com/api/talk', {
        body: '{}',
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      }),
    );

    expect(response.status).toBe(403);
  });
});
