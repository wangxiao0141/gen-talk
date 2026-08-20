'use client';

import { RunSettingsPanel } from '@/components/control-panel/run-settings-panel';
import { SceneEditorPanel } from '@/components/control-panel/scene-editor-panel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { CodexModelOption } from '@/lib/protocol';
import type { Settings } from '@/lib/settings';
import type { ModelId, Scene } from '@/src/types';

export interface ControlPanelProps {
  models: readonly ModelId[];
  codexModels: CodexModelOption[];
  codexModelsError: string | null;
  settings: Settings;
  onSettings: (patch: Partial<Settings>) => void;
  scene: Scene;
  onScene: (patch: Partial<Scene>) => void;
  presetId: string;
  onPreset: (id: string) => void;
  locked: boolean;
  disabled: boolean;
}

export function ControlPanel({
  models,
  codexModels,
  codexModelsError,
  settings,
  onSettings,
  scene,
  onScene,
  presetId,
  onPreset,
  locked,
  disabled,
}: ControlPanelProps) {
  return (
    <Tabs defaultValue="run" className="flex h-full flex-col gap-0">
      <div className="px-4 pt-4">
        <TabsList className="w-full">
          <TabsTrigger value="run">运行</TabsTrigger>
          <TabsTrigger value="scene">场景</TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="run" className="min-h-0 flex-1">
        <RunSettingsPanel
          models={models}
          codexModels={codexModels}
          codexModelsError={codexModelsError}
          settings={settings}
          onSettings={onSettings}
          disabled={disabled}
        />
      </TabsContent>

      <TabsContent value="scene" className="min-h-0 flex-1">
        <SceneEditorPanel
          scene={scene}
          onScene={onScene}
          presetId={presetId}
          onPreset={onPreset}
          locked={locked}
        />
      </TabsContent>
    </Tabs>
  );
}
