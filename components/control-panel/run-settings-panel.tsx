'use client';

import { LocalCodexSettings } from '@/components/local-codex-settings';
import { EffortSelect, ModelSelect, SliderRow } from '@/components/control-panel/setting-fields';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { BACKENDS, MODES, POLICIES, type Settings } from '@/lib/settings';
import type { CodexModelOption } from '@/lib/protocol';
import { MAX_BEAT_LINES } from '@/src/limits';
import type { ModelId } from '@/src/types';

export function RunSettingsPanel({
  models,
  codexModels,
  codexModelsError,
  settings,
  onSettings,
  disabled,
}: {
  models: readonly ModelId[];
  codexModels: CodexModelOption[];
  codexModelsError: string | null;
  settings: Settings;
  onSettings: (patch: Partial<Settings>) => void;
  disabled: boolean;
}) {
  return (
    <ScrollArea className="h-full">
      <div className="space-y-5 px-4 py-4">
        <div className="space-y-1.5">
          <Label className="text-xs">模型来源</Label>
          <Select
            value={settings.backend}
            disabled={disabled}
            onValueChange={(value) => onSettings({ backend: value as Settings['backend'] })}
          >
            <SelectTrigger size="sm" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BACKENDS.map((backend) => (
                <SelectItem key={backend.value} value={backend.value}>
                  {backend.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-muted-foreground/60 text-[11px] leading-snug">
            {BACKENDS.find((backend) => backend.value === settings.backend)?.hint}
          </p>
        </div>

        <Separator />

        {settings.backend === 'api' ? (
          <div className="space-y-1.5">
            <Label className="text-xs">产出方式</Label>
            <Select
              value={settings.mode}
              disabled={disabled}
              onValueChange={(value) => onSettings({ mode: value as Settings['mode'] })}
            >
              <SelectTrigger size="sm" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODES.map((mode) => (
                  <SelectItem key={mode.value} value={mode.value}>
                    {mode.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-muted-foreground/60 text-[11px] leading-snug">
              {MODES.find((mode) => mode.value === settings.mode)?.hint}
            </p>
          </div>
        ) : (
          <LocalCodexSettings
            models={codexModels}
            error={codexModelsError}
            settings={settings}
            disabled={disabled}
            onSettings={onSettings}
          />
        )}

        <Separator />

        {settings.backend === 'api' && settings.mode === 'multi' ? (
          <>
            <div className="space-y-1.5">
              <Label className="text-xs">调度策略</Label>
              <Select
                value={settings.policy}
                disabled={disabled}
                onValueChange={(value) => onSettings({ policy: value as Settings['policy'] })}
              >
                <SelectTrigger size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {POLICIES.map((policy) => (
                    <SelectItem key={policy.value} value={policy.value}>
                      {policy.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-muted-foreground/60 text-[11px] leading-snug">
                {POLICIES.find((policy) => policy.value === settings.policy)?.hint}
              </p>
            </div>
            <Separator />
          </>
        ) : null}

        {settings.backend === 'api' ? (
          <>
            <ModelSelect
              label="台词模型"
              value={settings.model}
              models={models}
              disabled={disabled}
              onChange={(model) => onSettings({ model })}
            />
            <EffortSelect
              label="台词思考强度"
              value={settings.effort}
              model={settings.model}
              disabled={disabled}
              onChange={(effort) => onSettings({ effort })}
            />
          </>
        ) : null}

        {settings.backend === 'api' &&
        settings.mode === 'multi' &&
        settings.policy === 'director' ? (
          <>
            <ModelSelect
              label="导演模型"
              value={settings.directorModel}
              models={models}
              disabled={disabled}
              onChange={(directorModel) => onSettings({ directorModel })}
            />
            <EffortSelect
              label="导演思考强度"
              value={settings.directorEffort}
              model={settings.directorModel}
              disabled={disabled}
              onChange={(directorEffort) => onSettings({ directorEffort })}
            />
            <p className="text-muted-foreground/60 text-[11px] leading-snug">
              导演是每句台词前的串行调用，会直接叠加到每句耗时上。嫌慢就换成
              claude-haiku-4-5，它只判断「下一句谁说」，不产出台词。
            </p>
          </>
        ) : null}

        <Separator />

        <SliderRow
          label="一次生成几句"
          value={settings.turns}
          display={`${settings.turns} 句`}
          min={1}
          max={30}
          disabled={disabled}
          onChange={(turns) => onSettings({ turns })}
        />

        {settings.backend === 'api' && settings.mode === 'single' ? (
          <SliderRow
            label="每次调用产出"
            value={settings.beatTarget}
            display={`${settings.beatTarget} 句`}
            min={1}
            max={MAX_BEAT_LINES}
            hint={`一次调用要几句。给大了单次响应更长、被截断的概率更高（截断时前半段能保住）。上限 ${MAX_BEAT_LINES}，要更长就自动多调几次。`}
            disabled={disabled}
            onChange={(beatTarget) => onSettings({ beatTarget })}
          />
        ) : null}

        {settings.backend === 'api' ? (
          <SliderRow
            label="温度"
            value={settings.temperature}
            display={settings.temperature.toFixed(2)}
            min={0}
            max={2}
            step={0.05}
            hint="高了更跳脱，低了更稳。默认 0.9"
            disabled={disabled}
            onChange={(temperature) => onSettings({ temperature })}
          />
        ) : null}

        <SliderRow
          label="喂给角色的历史"
          value={settings.historyWindow}
          display={settings.historyWindow === 0 ? '全部' : `最近 ${settings.historyWindow} 句`}
          min={0}
          max={30}
          hint="0 = 全部。调小能省 token，但角色会忘事"
          disabled={disabled}
          onChange={(historyWindow) => onSettings({ historyWindow })}
        />
      </div>
    </ScrollArea>
  );
}
