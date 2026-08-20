import { describe, expect, it, vi } from 'vitest';

import { RetryableError, looksLikeRefusal, withParseRetry } from '@/src/retry';

describe('parse retry policy', () => {
  it('retries only retryable failures and reports each failed attempt', async () => {
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new RetryableError('first'))
      .mockRejectedValueOnce(new RetryableError('second'))
      .mockResolvedValue('ok');
    const onRetry = vi.fn<(error: Error, attempt: number) => void>();

    await expect(withParseRetry(operation, 3, onRetry)).resolves.toBe('ok');
    expect(operation).toHaveBeenCalledTimes(3);
    expect(onRetry.mock.calls.map(([, attempt]) => attempt)).toEqual([1, 2]);
  });

  it('does not hide a non-retryable programming error', async () => {
    const operation = vi.fn<() => Promise<never>>().mockRejectedValue(new TypeError('broken'));

    await expect(withParseRetry(operation, 3)).rejects.toThrow(TypeError);
    expect(operation).toHaveBeenCalledOnce();
  });

  it('recognizes refusal text without matching an ordinary in-character line', () => {
    expect(looksLikeRefusal('作为一个AI助手，我不能扮演这个角色')).toBe(true);
    expect(looksLikeRefusal('不行，这个版本我不能签字。')).toBe(false);
  });
});
