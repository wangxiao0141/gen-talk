import { Conversation } from '@/src/engine';
import { createTalkEventResponse } from '@/src/server/talk-stream';
import { silenceExpectedWarnings } from '@/src/warnings';
import { isDirectorLine } from '@/lib/protocol';
import { MAX_TALK_REQUEST_BYTES, parseTalkRequest, type TalkRequest } from '@/src/talk-request';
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

export async function POST(req: Request) {
  const blocked = localOnlyResponse(req);
  if (blocked) return blocked;

  if (!process.env.AI_API_KEY) {
    return bad('服务端缺少 AI_API_KEY，把 .env.example 复制成 .env 并填好', 500);
  }

  let body: TalkRequest;
  try {
    body = parseTalkRequest(await readJsonBody(req, MAX_TALK_REQUEST_BYTES));
  } catch (error) {
    return bad(publicErrorMessage(error), errorStatus(error));
  }

  const { scene, transcript, turns, policy } = body;

  // 导演插话不是角色说的，不能当成"上一个说话的人"——否则竞价模式会把
  // 真正该回应的那个角色排除掉。往前找最近的角色台词。
  const lastCharacterLine = [...transcript].reverse().find((l) => !isDirectorLine(l));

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

  return createTalkEventResponse('POST /api/talk', async (stream) => {
    for (let i = 0; i < turns; i++) {
      if (req.signal.aborted || stream.closed) return stream.finish('aborted');

      // 只有第一句允许被指定说话人，之后交回调度。
      const override = i === 0 && body.speakerId ? { speakerId: body.speakerId } : undefined;

      // 这一句在 transcript 里的位置。调度结束就先发出去，客户端据此立占位。
      const index = transcript.length + i;

      const { line, meta } = await conversation.nextLine({
        override,
        onSpeaker: (speaker, m) =>
          stream.send({
            type: 'line-start',
            index,
            speakerId: speaker.id,
            speakerName: speaker.name,
            meta: m,
          }),
        onDelta: (delta) => stream.send({ type: 'line-delta', index, delta }),
      });

      stream.send({ type: 'line', line, meta });

      if (line.wantsToEnd) return stream.finish('wants-end');
    }
    stream.finish('complete');
  });
}
