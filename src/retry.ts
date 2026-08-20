import { NoObjectGeneratedError } from 'ai';

/**
 * 模型跳出角色的迹象。这个端点的 claude-* 后端注入了一层 agent 人设
 * （自称 Kiro），偶尔会压过角色扮演，直接以助手身份说话。
 *
 * 判断词要挑不会出现在正常台词里的：像"不能"这种日常词不能用
 * （"这个不能上线"是完全正常的台词），否则会误杀。
 */
const REFUSAL =
  /我作为一个?\s*AI|作为 ?AI ?(助手|模型)|我是一个 ?AI|我是 ?Kiro|无法扮演|不能扮演|不应该参与|跳出角色|角色扮演(请求|场景)|我的设计初衷|不能用工具完成/;

export function looksLikeRefusal(text: string): boolean {
  return REFUSAL.test(text);
}

/**
 * 引擎自己判定"这次白跑了，值得重试"时抛这个。
 *
 * 单 agent 那条路会遇到一种情况：HTTP 200、JSON 也合法，但 lines 是空数组，
 * 或者第一个元素就不合格。这既不是 NoObjectGeneratedError 也不是 RefusalError，
 * 但和它们一样该重试。
 */
export class RetryableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RetryableError';
  }
}

export class RefusalError extends Error {
  constructor(readonly text: string) {
    super(`模型跳出角色: ${text.slice(0, 60)}`);
    this.name = 'RefusalError';
  }
}

/**
 * 针对"解析失败"和"跳出角色"重试。
 *
 * 为什么不能靠 AI SDK 的 maxRetries：它只重试传输层错误（HTTP 失败、空响应）。
 * 解析失败时 HTTP 是 200，SDK 认为调用成功，直接把 NoObjectGeneratedError 抛出来，
 * 一次重试都不会做。实测这个端点解析失败率有 10~20%，不重试的话长对话几乎必断。
 *
 * @param fn 每次尝试实际执行的生成或解析操作。
 * @param attempts 总尝试次数（含第一次）
 * @param onRetry 一次可重试失败后的观测回调。
 */
export async function withParseRetry<T>(
  fn: () => Promise<T>,
  attempts: number,
  onRetry?: (error: Error, attempt: number) => void,
): Promise<T> {
  let last: Error | undefined;

  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      const retryable =
        NoObjectGeneratedError.isInstance(e) ||
        e instanceof RefusalError ||
        e instanceof RetryableError;
      if (!retryable) throw e;

      last = e;
      onRetry?.(last, i + 1);
    }
  }

  throw last ?? new Error('withParseRetry: attempts 必须大于 0');
}
