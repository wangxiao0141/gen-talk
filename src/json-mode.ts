import type { LanguageModelMiddleware } from 'ai';
import { IncrementalJsonExtractor, coerceToJson } from './extract-json';

/**
 * 流分片类型。从中间件签名里推导，不从 'ai' 直接导入——它导出的
 * Experimental_LanguageModelStreamPart 是另一个更宽的联合（多了
 * TextStreamFilePart），和 wrapStream 要求的 V4 联合不兼容。
 * 这样推导出来的永远是当前版本 wrapStream 真正要的那个类型。
 */
type StreamResult = Awaited<
  ReturnType<NonNullable<LanguageModelMiddleware['wrapStream']>>
>;
type StreamPart =
  StreamResult['stream'] extends ReadableStream<infer P> ? P : never;

/**
 * 一个中间件干三件事：schema 进提示词、非流式抠 JSON、流式增量抠 JSON。
 *
 * 为什么不用 SDK 自带的 extractJsonMiddleware()：
 *   - 它的默认 transform 只剥首尾 markdown 围栏，`^` 锚点对"散文前缀 + JSON"匹配不上。
 *   - 传自定义 transform 能解决上面那点，但它会因此切到 `buffering` 模式
 *     （见该包 middleware/extract-json-middleware.ts 里
 *     `phase: hasCustomTransform ? 'buffering' : 'prefix'`），整段文本攒到
 *     text-end 才吐——流式直接没了。
 * 两个需求它只能满足一个，所以自己写。
 */
export const jsonModeMiddleware: LanguageModelMiddleware = {
  /**
   * 把 JSON Schema 塞进 system 提示词。
   *
   * @ai-sdk/openai-compatible 在 supportsStructuredOutputs 为 false 时，会把
   * { type:'json', schema } 降级成 { type:'json_object' }（见该包
   * chat/openai-compatible-chat-language-model.ts 的 response_format 分支）——
   * 模型被告知"要返回 JSON"，但没被告知"返回哪个 JSON"。实测该端点上的 claude-*
   * 也不执行 json_schema，于是两边都拿不到符合 schema 的结果。这里补上缺的那一半。
   */
  async transformParams({ params }) {
    const rf = params.responseFormat;
    if (rf?.type !== 'json' || rf.schema == null) return params;

    const instruction = [
      '# 输出格式（硬性要求）',
      '只输出一个 JSON 对象，符合下面的 JSON Schema。',
      '不要写解释、不要加 markdown 代码块围栏、不要在 JSON 前后加任何文字。',
      'schema 里 required 列出的字段必须全部出现；可以为 null 的字段没有内容时给 null，不要省略。',
      '',
      'JSON Schema:',
      JSON.stringify(rf.schema),
    ].join('\n');

    const prompt = [...params.prompt];
    const i = prompt.findIndex((m) => m.role === 'system');
    const existing = i >= 0 ? prompt[i] : undefined;

    if (existing?.role === 'system') {
      prompt[i] = { ...existing, content: `${existing.content}\n\n${instruction}` };
    } else {
      prompt.unshift({ role: 'system', content: instruction });
    }

    return { ...params, prompt };
  },

  async wrapGenerate({ doGenerate }) {
    const { content, ...rest } = await doGenerate();
    return {
      content: content.map((part) =>
        part.type === 'text' ? { ...part, text: coerceToJson(part.text) } : part,
      ),
      ...rest,
    };
  },

  async wrapStream({ doStream }) {
    const { stream, ...rest } = await doStream();

    // 每个 text block 一个提取器。正常只有一个，但协议允许多个。
    const extractors = new Map<string, IncrementalJsonExtractor>();

    return {
      stream: stream.pipeThrough(
        new TransformStream<StreamPart, StreamPart>({
          transform(chunk, controller) {
            if (chunk.type === 'text-start') {
              extractors.set(chunk.id, new IncrementalJsonExtractor());
              controller.enqueue(chunk);
              return;
            }

            if (chunk.type === 'text-delta') {
              const ex = extractors.get(chunk.id);
              if (!ex) {
                controller.enqueue(chunk);
                return;
              }
              // 第一个 `{` 之前的内容会被吃掉，顶层对象收尾之后的也一样，
              // 所以这里经常拿到空串——空的就别往下发。
              const delta = ex.push(chunk.delta);
              if (delta) controller.enqueue({ ...chunk, delta });
              return;
            }

            if (chunk.type === 'text-end') {
              const ex = extractors.get(chunk.id);
              if (ex) {
                const tail = ex.end();
                if (tail) controller.enqueue({ ...chunk, type: 'text-delta', delta: tail });
                extractors.delete(chunk.id);
              }
              controller.enqueue(chunk);
              return;
            }

            controller.enqueue(chunk);
          },
        }),
      ),
      ...rest,
    };
  },
};
