import { describe, expect, it } from 'vitest';

import { DEFAULT_SETTINGS, effortWarning, toRunSettings } from '@/lib/settings';
import { hueMap, toMessage, type Entry } from '@/lib/talk-messages';
import { directorLine } from '@/src/director';

const scene = {
  premise: '测试场景',
  characters: [
    { id: 'a', name: '甲', persona: '甲', goal: '甲的目标' },
    { id: 'b', name: '乙', persona: '乙', goal: '乙的目标' },
  ],
};

describe('client settings and message projection', () => {
  it('removes UI sentinel values before sending a request', () => {
    const settings = toRunSettings({
      ...DEFAULT_SETTINGS,
      backend: 'codex',
      codexModel: 'default',
      codexEffort: 'default',
      historyWindow: 0,
    });

    expect(settings.mode).toBe('single');
    expect(settings.codexModel).toBeUndefined();
    expect(settings.codexEffort).toBeUndefined();
    expect(settings.historyWindow).toBeUndefined();
  });

  it('warns only for a reasoning-by-default model with unspecified effort', () => {
    expect(effortWarning('gpt-5.6-luna', 'none')).toContain('放开推理');
    expect(effortWarning('gpt-5.6-luna', 'low')).toBeNull();
    expect(effortWarning('claude-sonnet-5', 'none')).toBeNull();
  });

  it('projects director entries as user messages and keeps stable character hues', () => {
    const line = directorLine(3, '继续追问风险');
    const entry: Entry = { line, meta: null };
    const hues = hueMap(scene);
    const message = toMessage(entry, hues);

    expect(message.id).toBe('d-3');
    expect(message.role).toBe('user');
    expect(hues.get('a')).not.toBe(hues.get('b'));
  });
});
