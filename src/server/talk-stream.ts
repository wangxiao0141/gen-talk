import type { TalkEvent } from '@/lib/protocol';

import { publicErrorMessage, reportServerError } from './http';

type FinishReason = Extract<TalkEvent, { type: 'done' }>['reason'];

export interface TalkEventStream {
  readonly closed: boolean;
  send: (event: TalkEvent) => void;
  finish: (reason: FinishReason) => void;
  fail: (error: unknown) => void;
  close: () => void;
}

export function createTalkEventResponse(
  scope: string,
  run: (stream: TalkEventStream) => Promise<void>,
): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;

      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // 客户端可能已经断开并关闭了流。
        }
      };

      const send = (event: TalkEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          closed = true;
        }
      };

      const stream: TalkEventStream = {
        get closed() {
          return closed;
        },
        send,
        close,
        finish(reason) {
          send({ type: 'done', reason });
          close();
        },
        fail(error) {
          reportServerError(scope, error);
          send({ type: 'error', message: publicErrorMessage(error) });
        },
      };

      try {
        await run(stream);
      } catch (error) {
        stream.fail(error);
      } finally {
        stream.close();
      }
    },
  });

  return new Response(body, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
