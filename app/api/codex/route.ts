import { listLocalCodexModels, runLocalCodex, toDialogueLines } from '@/src/codex';
import type { CodexRequest, LocalCodexLineMeta, TalkEvent } from '@/lib/protocol';
import { MAX_CODEX_REQUEST_BYTES, parseCodexRequest } from '@/src/codex-request';
import {
  errorStatus,
  localOnlyResponse,
  publicErrorMessage,
  readJsonBody,
  reportServerError,
} from '@/src/server/http';

export const runtime = 'nodejs';
export const maxDuration = 300;

function bad(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

export function localCodexEnabled(nodeEnv = process.env.NODE_ENV): boolean {
  return nodeEnv !== 'production';
}

export function GET() {
  if (!localCodexEnabled()) return bad('本地 Codex 仅在开发环境可用', 404);
  try {
    return Response.json({ models: listLocalCodexModels() });
  } catch (error) {
    return bad(error instanceof Error ? error.message : String(error), 503);
  }
}

export async function POST(req: Request) {
  if (!localCodexEnabled()) return bad('本地 Codex 仅在开发环境可用', 404);
  const blocked = localOnlyResponse(req);
  if (blocked) return blocked;

  let body: CodexRequest;
  try {
    body = parseCodexRequest(await readJsonBody(req, MAX_CODEX_REQUEST_BYTES));
  } catch (error) {
    return bad(publicErrorMessage(error), errorStatus(error));
  }

  const { scene, transcript, turns, historyWindow, codexModel, codexEffort } = body;

  const encoder = new TextEncoder();
  const runController = new AbortController();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;

      const send = (event: TalkEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
        } catch {
          closed = true;
          runController.abort();
        }
      };

      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // 客户端已经断开。
        }
      };

      const onRequestAbort = () => runController.abort();
      req.signal.addEventListener('abort', onRequestAbort, { once: true });

      try {
        const beat = await runLocalCodex({
          scene,
          transcript,
          target: turns,
          historyWindow,
          model: codexModel,
          effort: codexEffort,
          signal: runController.signal,
        });
        if (runController.signal.aborted || closed) return;

        const lines = toDialogueLines(beat, scene, transcript.length);
        for (let index = 0; index < lines.length; index++) {
          const line = lines[index]!;
          const output = beat.lines[index]!;
          const meta: LocalCodexLineMeta = {
            policy: 'codex',
            reason: beat.plan,
            intent: output.intent,
            model: beat.model,
          };
          send({ type: 'line', line, meta });
        }

        send({ type: 'beat', plan: beat.plan, produced: lines.length, target: turns });
        send({
          type: 'done',
          reason: lines.at(-1)?.wantsToEnd ? 'wants-end' : 'complete',
        });
      } catch (error) {
        if (!runController.signal.aborted) {
          reportServerError('POST /api/codex', error);
          send({
            type: 'error',
            message: publicErrorMessage(error),
          });
        }
      } finally {
        req.signal.removeEventListener('abort', onRequestAbort);
        close();
      }
    },
    cancel() {
      runController.abort();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
