'use client';

import { useCallback, useMemo, useState } from 'react';
import { AssistantRuntimeProvider } from '@assistant-ui/react';

import { ControlPanel } from '@/components/control-panel';
import { Thread } from '@/components/thread';
import { Badge } from '@/components/ui/badge';
import { PRESETS } from '@/lib/presets';
import {
  DEFAULT_SETTINGS,
  toRunSettings,
  type Settings,
} from '@/lib/settings';
import { useTalk } from '@/lib/use-talk';
import type { ModelId, Scene } from '@/src/types';

export function TalkApp({ models }: { models: readonly ModelId[] }) {
  const [presetId, setPresetId] = useState(PRESETS[0]!.id);
  const [scene, setScene] = useState<Scene>(PRESETS[0]!.scene);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  const runSettings = useMemo(() => toRunSettings(settings), [settings]);
  const { runtime, entries, isRunning, error, run, stop, reset } = useTalk(
    scene,
    runSettings,
  );

  const patchSettings = useCallback(
    (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })),
    [],
  );

  const patchScene = useCallback(
    (patch: Partial<Scene>) => setScene((s) => ({ ...s, ...patch })),
    [],
  );

  const pickPreset = useCallback((id: string) => {
    const preset = PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setPresetId(id);
    setScene(preset.scene);
  }, []);

  // 有台词之后就不让改场景了：改了会和已生成的内容对不上。
  const locked = entries.length > 0;

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <div className="flex h-dvh flex-col">
        <header className="flex shrink-0 items-center gap-3 border-b px-4 py-3">
          <h1 className="text-sm font-semibold">gen-talk</h1>
          <span className="text-muted-foreground text-sm">
            {scene.title ?? '未命名场景'}
          </span>
          <Badge variant="secondary" className="text-[10px]">
            {scene.characters.length} 个角色
          </Badge>
          {entries.length ? (
            <Badge variant="outline" className="text-[10px]">
              {entries.length} 句
            </Badge>
          ) : null}
          {isRunning ? (
            <Badge className="animate-pulse text-[10px]">生成中</Badge>
          ) : null}
        </header>

        <div className="flex min-h-0 flex-1">
          <aside className="hidden w-80 shrink-0 border-r md:block">
            <ControlPanel
              models={models}
              settings={settings}
              onSettings={patchSettings}
              scene={scene}
              onScene={patchScene}
              presetId={presetId}
              onPreset={pickPreset}
              locked={locked || isRunning}
              disabled={isRunning}
            />
          </aside>

          <main className="min-w-0 flex-1">
            <Thread
              characters={scene.characters}
              isRunning={isRunning}
              error={error}
              turns={settings.turns}
              onRun={run}
              onStop={stop}
              onReset={reset}
            />
          </main>
        </div>
      </div>
    </AssistantRuntimeProvider>
  );
}
