import { MAX_BEAT_LINES, Screenplay } from '@/src/screenplay';
import { MODELS } from '@/src/model';
import { silenceExpectedWarnings } from '@/src/warnings';
import type { ScreenplayRequest, TalkEvent } from '@/lib/protocol';
import type { ModelId } from '@/src/types';

// 引擎用 Node 的东西（AI SDK、process.env），不能跑在 edge 上。
export const runtime = 'nodejs';
export const maxDuration = 300;

silenceExpectedWarnings();

const MAX_TURNS = 50;

function bad(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

/**
 * 单 agent 群戏：一次调用产出一整段，模型自己兼任导演和所有演员。
 *
 * 和 /api/talk 的区别只在服务端：事件流是同一套（line-start / line-delta /
 * line / done），客户端不用分支。多出来的一条 beat 事件带这一段的整体安排，
 * 不认它也不影响。
 *
 * ⚠️ 和 /api/talk 一样没有任何鉴权。任何能访问到这个服务的人都能消耗 API 额度，
 * 部署前必须加访问控制。
 */
export async function POST(req: Request) {
  if (!process.env.AI_API_KEY) {
    return bad('服务端缺少 AI_API_KEY，把 .env.example 复制成 .env 并填好', 500);
  }

  let body: ScreenplayRequest;
  try {
    body = (await req.json()) as ScreenplayRequest;
  } catch {
    return bad('请求体不是合法 JSON');
  }

  const { scene, transcript = [], turns, beatTarget } = body;

  if (!scene?.characters || scene.characters.length < 2) {
    return bad('至少需要两个角色才能对话');
  }
  if (!Number.isInteger(turns) || turns < 1 || turns > MAX_TURNS) {
    return bad(`turns 要是 1..${MAX_TURNS} 的整数`);
  }
  if (
    beatTarget !== undefined &&
    (!Number.isInteger(beatTarget) || beatTarget < 1 || beatTarget > MAX_BEAT_LINES)
  ) {
    return bad(`beatTarget 要是 1..${MAX_BEAT_LINES} 的整数`);
  }
  if (body.model && !MODELS.includes(body.model as ModelId)) {
    return bad(`未知模型 ${body.model}`);
  }

  // 导演插话原样留在 transcript 里：这条路上它会渲染成「导演：…」，
  // 模型当场外指令读（见 screenplay-prompt.ts 的 beatPrompt）。
  const screenplay = Screenplay.restore(
    { scene, transcript, lastSpeakerId: null },
    {
      model: body.model,
      effort: body.effort,
      beatTarget,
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
        const produced = await screenplay.run(turns, {
          onLineStart: ({ index, speaker, meta }) =>
            send({
              type: 'line-start',
              index,
              speakerId: speaker.id,
              speakerName: speaker.name,
              meta,
            }),
          onDelta: ({ index, delta }) => send({ type: 'line-delta', index, delta }),
          onLine: (line, meta) => send({ type: 'line', line, meta }),
          // 立了占位却没能过校验的，撤掉，别在界面上留一条转圈的半截台词。
          onLineDrop: ({ index }) => send({ type: 'line-drop', index }),
          onBeat: (_lines, meta) =>
            send({
              type: 'beat',
              plan: meta.plan,
              produced: meta.produced,
              target: meta.target,
            }),
          // 某一段彻底失败时不抛：前面几段照常留着，把原因报给客户端。
          onError: (err) => send({ type: 'error', message: err.message }),
          shouldStop: () => req.signal.aborted || closed,
        });

        if (req.signal.aborted || closed) return finish('aborted');
        finish(produced.at(-1)?.wantsToEnd ? 'wants-end' : 'complete');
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
