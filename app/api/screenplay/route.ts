import { Screenplay } from '@/src/screenplay';
import { createTalkEventResponse } from '@/src/server/talk-stream';
import { silenceExpectedWarnings } from '@/src/warnings';
import {
  MAX_TALK_REQUEST_BYTES,
  parseScreenplayRequest,
  type ScreenplayRequest,
} from '@/src/talk-request';
import {
  errorStatus,
  localOnlyResponse,
  publicErrorMessage,
  readJsonBody,
} from '@/src/server/http';

// 引擎用 Node 的东西（AI SDK、process.env），不能跑在 edge 上。
export const runtime = 'nodejs';
export const maxDuration = 300;

silenceExpectedWarnings();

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
  const blocked = localOnlyResponse(req);
  if (blocked) return blocked;

  if (!process.env.AI_API_KEY) {
    return bad('服务端缺少 AI_API_KEY，把 .env.example 复制成 .env 并填好', 500);
  }

  let body: ScreenplayRequest;
  try {
    body = parseScreenplayRequest(await readJsonBody(req, MAX_TALK_REQUEST_BYTES));
  } catch (error) {
    return bad(publicErrorMessage(error), errorStatus(error));
  }

  const { scene, transcript, turns, beatTarget } = body;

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

  return createTalkEventResponse('POST /api/screenplay', async (stream) => {
    const produced = await screenplay.run(turns, {
      onLineStart: ({ index, speaker, meta }) =>
        stream.send({
          type: 'line-start',
          index,
          speakerId: speaker.id,
          speakerName: speaker.name,
          meta,
        }),
      onDelta: ({ index, delta }) => stream.send({ type: 'line-delta', index, delta }),
      onLine: (line, meta) => stream.send({ type: 'line', line, meta }),
      // 立了占位却没能过校验的，撤掉，别在界面上留一条转圈的半截台词。
      onLineDrop: ({ index }) => stream.send({ type: 'line-drop', index }),
      onBeat: (_lines, meta) =>
        stream.send({
          type: 'beat',
          plan: meta.plan,
          produced: meta.produced,
          target: meta.target,
        }),
      // 一段失败时保留前面产出并继续；fail 统一负责日志和 production 脱敏。
      onError: (error) => stream.fail(error),
      shouldStop: () => req.signal.aborted || stream.closed,
    });

    if (req.signal.aborted || stream.closed) return stream.finish('aborted');
    stream.finish(produced.at(-1)?.wantsToEnd ? 'wants-end' : 'complete');
  });
}
