import { Conversation } from '@/src/engine';
import { MODELS } from '@/src/model';
import { silenceExpectedWarnings } from '@/src/warnings';
import {
  isDirectorLine,
  type TalkEvent,
  type TalkRequest,
} from '@/lib/protocol';
import type { DialogueLine, ModelId } from '@/src/types';

// 引擎用 Node 的东西（AI SDK、process.env），不能跑在 edge 上。
export const runtime = 'nodejs';
export const maxDuration = 300;

silenceExpectedWarnings();

const MAX_TURNS = 50;

function bad(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

export async function POST(req: Request) {
  if (!process.env.AI_API_KEY) {
    return bad('服务端缺少 AI_API_KEY，把 .env.example 复制成 .env 并填好', 500);
  }

  let body: TalkRequest;
  try {
    body = (await req.json()) as TalkRequest;
  } catch {
    return bad('请求体不是合法 JSON');
  }

  const { scene, transcript = [], turns, policy } = body;

  if (!scene?.characters || scene.characters.length < 2) {
    return bad('至少需要两个角色才能对话');
  }
  if (!Number.isInteger(turns) || turns < 1 || turns > MAX_TURNS) {
    return bad(`turns 要是 1..${MAX_TURNS} 的整数`);
  }
  for (const id of [body.model, body.directorModel]) {
    if (id && !MODELS.includes(id as ModelId)) return bad(`未知模型 ${id}`);
  }

  // 导演插话不是角色说的，不能当成"上一个说话的人"——否则竞价模式会把
  // 真正该回应的那个角色排除掉。往前找最近的角色台词。
  const lastCharacterLine = [...transcript]
    .reverse()
    .find((l) => !isDirectorLine(l));

  const conversation = Conversation.restore(
    {
      scene,
      transcript,
      lastSpeakerId: lastCharacterLine?.speakerId ?? null,
    },
    {
      policy,
      model: body.model,
      directorModel: body.directorModel,
      effort: body.effort,
      directorEffort: body.directorEffort,
      temperature: body.temperature,
      historyWindow: body.historyWindow,
    },
  );

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;

      const send = (event: TalkEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
        } catch {
          // 客户端已经断开，后面的 enqueue 也没意义了。
          closed = true;
        }
      };

      const finish = (reason: 'complete' | 'wants-end' | 'aborted') => {
        send({ type: 'done', reason });
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            /* 已经关了 */
          }
        }
      };

      try {
        for (let i = 0; i < turns; i++) {
          if (req.signal.aborted || closed) return finish('aborted');

          // 只有第一句允许被指定说话人，之后交回调度。
          const override =
            i === 0 && body.speakerId
              ? { speakerId: body.speakerId }
              : undefined;

          // 这一句在 transcript 里的位置。调度结束就先发出去，客户端据此立占位。
          const index = transcript.length + i;

          const { line, meta } = await conversation.nextLine({
            override,
            onSpeaker: (speaker, m) =>
              send({
                type: 'line-start',
                index,
                speakerId: speaker.id,
                speakerName: speaker.name,
                meta: m,
              }),
            onDelta: (delta) => send({ type: 'line-delta', index, delta }),
          });

          send({ type: 'line', line: line as DialogueLine, meta });

          if (line.wantsToEnd) return finish('wants-end');
        }
        finish('complete');
      } catch (err) {
        send({
          type: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            /* 已经关了 */
          }
        }
      }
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
