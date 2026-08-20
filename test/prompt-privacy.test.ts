import { describe, expect, it } from 'vitest';

import { renderOmniscientTranscript, renderTranscript } from '@/src/prompt';
import type { DialogueLine } from '@/src/types';

const transcript: DialogueLine[] = [
  {
    index: 0,
    speakerId: 'a',
    speakerName: '甲',
    text: '我没意见。',
    thought: '绝对不能让他发现。',
    emotion: null,
    action: null,
    addressedTo: ['b'],
    wantsToEnd: false,
  },
  {
    index: 1,
    speakerId: 'b',
    speakerName: '乙',
    text: '那就这样？',
    thought: '他说谎了。',
    emotion: null,
    action: null,
    addressedTo: ['a'],
    wantsToEnd: false,
  },
];

describe('transcript privacy', () => {
  it('shows only the viewer own thoughts in multi-agent mode', () => {
    const forA = renderTranscript(transcript, 'a');

    expect(forA).toContain('绝对不能让他发现');
    expect(forA).not.toContain('他说谎了');
  });

  it('shows no thoughts to the director and all thoughts to the omniscient writer', () => {
    const forDirector = renderTranscript(transcript, null);
    const omniscient = renderOmniscientTranscript(transcript);

    expect(forDirector).not.toContain('绝对不能让他发现');
    expect(forDirector).not.toContain('他说谎了');
    expect(omniscient).toContain('绝对不能让他发现');
    expect(omniscient).toContain('他说谎了');
  });

  it('applies the history window without changing privacy', () => {
    const visible = renderTranscript(transcript, 'a', 1);

    expect(visible).not.toContain('我没意见');
    expect(visible).not.toContain('他说谎了');
    expect(visible).toContain('那就这样');
  });
});
