/**
 * 关掉一条预期内的警告，其他照常打印。
 *
 * AI SDK 会对每次带 schema 的 claude-* 调用警告
 * `The feature "responseFormat" is not supported`——因为
 * @ai-sdk/openai-compatible 把 { type:'json', schema } 降级成了 json_object。
 * 这正是本项目的设计（schema 由 jsonModeMiddleware 进提示词），所以这条噪音
 * 要静音；但别的警告是真信号，不能一起用 AI_SDK_LOG_WARNINGS=false 全关掉。
 */
export function silenceExpectedWarnings(): void {
  const g = globalThis as {
    AI_SDK_LOG_WARNINGS?:
      | false
      | ((options: {
          warnings: Array<{ type: string; feature?: string }>;
          provider: string;
          model: string;
        }) => void);
  };

  g.AI_SDK_LOG_WARNINGS = ({ warnings, provider, model }) => {
    const rest = warnings.filter(
      (w) => !(w.type === 'unsupported' && w.feature === 'responseFormat'),
    );
    for (const w of rest) {
      console.warn(`AI SDK Warning (${provider} / ${model}):`, JSON.stringify(w));
    }
  };
}
