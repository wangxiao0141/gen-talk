'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AssistantRuntimeProvider } from '@assistant-ui/react';

import { ControlPanel } from '@/components/control-panel';
import { Thread } from '@/components/thread';
import { Badge } from '@/components/ui/badge';
import { PRESETS } from '@/lib/presets';
import { DEFAULT_SETTINGS, toRunSettings, type Settings } from '@/lib/settings';
import { useTalk } from '@/lib/use-talk';
import type { CodexModelOption } from '@/lib/protocol';
import type { ModelId, Scene } from '@/src/types';

export function TalkApp({ models }: { models: readonly ModelId[] }) {
  const [presetId, setPresetId] = useState(PRESETS[0]!.id);
  const [scene, setScene] = useState<Scene>(PRESETS[0]!.scene);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [codexModels, setCodexModels] = useState<CodexModelOption[]>([]);
  const [codexModelsError, setCodexModelsError] = useState<string | null>(null);

  useEffect(() => {
    if (settings.backend !== 'codex') return undefined;
    const controller = new AbortController();
    // 切换到 Codex 后，旧的目录错误不再代表这次请求。
    // oxlint-disable-next-line react/set-state-in-effect -- effect owns the external request lifecycle
    setCodexModelsError(null);
    void (async () => {
      try {
        const response = await fetch('/api/codex', { signal: controller.signal });
        const body = (await response.json()) as {
          models?: CodexModelOption[];
          error?: string;
        };
        if (!response.ok || !body.models) {
          setCodexModelsError(body.error ?? `读取本地模型失败：HTTP ${response.status}`);
          return;
        }
        setCodexModels(body.models);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setCodexModelsError(error instanceof Error ? error.message : String(error));
        }
      }
    })();
    return () => controller.abort();
  }, [settings.backend]);

  const runSettings = useMemo(() => toRunSettings(settings), [settings]);
  const { runtime, entries, isRunning, error, run, stop, reset } = useTalk(scene, runSettings);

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
  let backendLabel = '本地 Codex';
  if (settings.backend === 'api') backendLabel = '兼容 API';
  else if (settings.codexModel !== 'default') backendLabel = settings.codexModel;

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <div className="flex h-dvh flex-col">
        <header className="flex shrink-0 items-center gap-3 border-b px-4 py-3">
          <h1 className="text-sm font-semibold">gen-talk</h1>
          <span className="text-muted-foreground text-sm">{scene.title ?? '未命名场景'}</span>
          <Badge variant="secondary" className="text-[10px]">
            {scene.characters.length} 个角色
          </Badge>
          <Badge variant="outline" className="text-[10px]">
            {backendLabel}
          </Badge>
          {entries.length ? (
            <Badge variant="outline" className="text-[10px]">
              {entries.length} 句
            </Badge>
          ) : null}
          {isRunning ? <Badge className="animate-pulse text-[10px]">生成中</Badge> : null}
        </header>

        <div className="flex min-h-0 flex-1">
          <aside className="hidden w-80 shrink-0 border-r md:block">
            <ControlPanel
              models={models}
              codexModels={codexModels}
              codexModelsError={codexModelsError}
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
              canForceSpeaker={settings.backend === 'api' && settings.mode === 'multi'}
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
