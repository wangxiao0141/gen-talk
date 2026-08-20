import { describe, expect, it } from 'vitest';

import { parseScreenplayRequest, parseTalkRequest } from '@/src/talk-request';

const scene = {
  premise: '上线前夜，团队决定是否发布。',
  characters: [
    { id: 'product', name: '产品', persona: '着急上线', goal: '按时发布' },
    { id: 'qa', name: '测试', persona: '谨慎', goal: '阻止有缺陷的版本' },
  ],
};

describe('talk request contracts', () => {
  it('accepts a valid multi-agent request and preserves its public fields', () => {
    const request = parseTalkRequest({
      scene,
      transcript: [],
      turns: 4,
      policy: 'director',
      model: 'gpt-5.6-luna',
      effort: 'low',
    });

    expect(request.turns).toBe(4);
    expect(request.policy).toBe('director');
    expect(request.scene.characters.map((character) => character.id)).toEqual(['product', 'qa']);
  });

  it.each([
    ['unknown policy', { policy: 'random' }],
    ['turn count above the limit', { turns: 51 }],
    ['unknown model', { model: 'invented-model' }],
  ])('rejects %s before model execution', (_name, patch) => {
    expect(() =>
      parseTalkRequest({
        scene,
        transcript: [],
        turns: 4,
        policy: 'director',
        ...patch,
      }),
    ).toThrow(/请求参数不合法/);
  });

  it('rejects duplicate character ids and a forced speaker outside the scene', () => {
    expect(() =>
      parseTalkRequest({
        scene: { ...scene, characters: [scene.characters[0], scene.characters[0]] },
        transcript: [],
        turns: 1,
        policy: 'director',
      }),
    ).toThrow(/请求参数不合法/);

    expect(() =>
      parseTalkRequest({
        scene,
        transcript: [],
        turns: 1,
        policy: 'round-robin',
        speakerId: 'outsider',
      }),
    ).toThrow(/请求参数不合法/);
  });

  it('applies the screenplay beat limit at the public boundary', () => {
    expect(() =>
      parseScreenplayRequest({
        scene,
        transcript: [],
        turns: 4,
        beatTarget: 13,
      }),
    ).toThrow(/请求参数不合法/);
  });
});
