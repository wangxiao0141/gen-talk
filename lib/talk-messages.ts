import type { ThreadMessageLike } from '@assistant-ui/react';

import { isDirectorLine, type LineSchedule } from '@/lib/protocol';
import type { DialogueLine, Scene } from '@/src/types';

export interface Entry {
  line: DialogueLine;
  meta: LineSchedule | null;
  streaming?: boolean;
}

export interface LineMeta {
  kind: 'line' | 'director';
  speakerId: string;
  speakerName: string;
  hue: number;
  thought: string | null;
  emotion: string | null;
  action: string | null;
  addressedTo: string[];
  wantsToEnd: boolean;
  policy: string | null;
  reason: string | null;
  intent: string | null;
  model: string | null;
}

export function hueMap(scene: Scene): Map<string, number> {
  const step = 360 / Math.max(scene.characters.length, 1);
  return new Map(
    scene.characters.map((character, index) => [
      character.id,
      Math.round((index * step + 25) % 360),
    ]),
  );
}

export function toMessage(entry: Entry, hues: Map<string, number>): ThreadMessageLike {
  const { line, meta } = entry;
  const director = isDirectorLine(line);
  const custom: LineMeta = {
    kind: director ? 'director' : 'line',
    speakerId: line.speakerId,
    speakerName: line.speakerName,
    hue: hues.get(line.speakerId) ?? 0,
    thought: line.thought,
    emotion: line.emotion,
    action: line.action,
    addressedTo: line.addressedTo,
    wantsToEnd: line.wantsToEnd,
    policy: meta?.policy ?? null,
    reason: meta?.reason ?? null,
    intent: meta?.intent ?? null,
    model: meta?.model ?? null,
  };

  return {
    id: `${director ? 'd' : 'l'}-${line.index}`,
    role: director ? 'user' : 'assistant',
    content: [{ type: 'text', text: line.text }],
    status: entry.streaming ? { type: 'running' } : { type: 'complete', reason: 'stop' },
    metadata: { custom: custom as unknown as Record<string, unknown> },
  };
}
