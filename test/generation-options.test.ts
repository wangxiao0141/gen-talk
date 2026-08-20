import { describe, expect, it } from 'vitest';

import {
  resolveGenerationRuntimeOptions,
  validateConversationScene,
} from '@/src/generation-options';

const scene = {
  premise: '测试',
  characters: [
    { id: 'a', name: '甲', persona: '甲', goal: '甲的目标' },
    { id: 'b', name: '乙', persona: '乙', goal: '乙的目标' },
  ],
};

describe('shared generation options', () => {
  it('accepts a valid scene and rejects the two shared invalid cases', () => {
    expect(() => validateConversationScene(scene)).not.toThrow();
    expect(() =>
      validateConversationScene({ ...scene, characters: [scene.characters[0]!] }),
    ).toThrow(/至少需要两个角色/);
    expect(() =>
      validateConversationScene({
        ...scene,
        characters: [scene.characters[0]!, { ...scene.characters[1]!, id: 'a' }],
      }),
    ).toThrow(/角色 id 有重复/);
  });

  it('resolves shared defaults without changing explicit values', () => {
    expect(resolveGenerationRuntimeOptions({})).toEqual({
      temperature: 0.9,
      historyWindow: undefined,
      maxRetries: 4,
      parseAttempts: 3,
      onRetry: undefined,
    });

    const onRetry = () => undefined;
    expect(
      resolveGenerationRuntimeOptions({
        temperature: 0,
        historyWindow: 8,
        maxRetries: 0,
        parseAttempts: 1,
        onRetry,
      }),
    ).toEqual({ temperature: 0, historyWindow: 8, maxRetries: 0, parseAttempts: 1, onRetry });
  });
});
