import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Settings } from '@/lib/settings';
import type { CodexModelOption, CodexReasoningEffort } from '@/lib/protocol';

const EFFORT_LABELS: Record<CodexReasoningEffort, string> = {
  none: '无',
  low: '低',
  medium: '中',
  high: '高',
  xhigh: '超高',
  max: '最大',
  ultra: '极致（自动委派）',
};

export interface LocalCodexSettingsProps {
  models: CodexModelOption[];
  error: string | null;
  settings: Settings;
  disabled: boolean;
  onSettings: (patch: Partial<Settings>) => void;
}

export function LocalCodexSettings({
  models,
  error,
  settings,
  disabled,
  onSettings,
}: LocalCodexSettingsProps) {
  const defaultModel = models.find((model) => model.isDefault);
  const selectedModel =
    settings.codexModel === 'default'
      ? defaultModel
      : models.find((model) => model.id === settings.codexModel);

  return (
    <div className="flex flex-col gap-4">
      <p className="border-muted-foreground/30 text-muted-foreground rounded-md border border-dashed px-3 py-2 text-[11px] leading-snug">
        本地 Codex 固定使用单 agent，一次启动一个临时任务生成这一段。模型目录来自当前 Codex
        CLI，账号权限会在运行时确认。
      </p>

      <div className="flex flex-col gap-1.5">
        <Label className="text-xs">本地模型</Label>
        <Select
          value={settings.codexModel}
          disabled={disabled || models.length === 0}
          onValueChange={(codexModel) => onSettings({ codexModel, codexEffort: 'default' })}
        >
          <SelectTrigger size="sm" className="w-full">
            <SelectValue placeholder="读取本地模型…" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="default">
              Codex 默认{defaultModel ? `（${defaultModel.label}）` : ''}
            </SelectItem>
            {models.map((model) => (
              <SelectItem key={model.id} value={model.id}>
                {model.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label className="text-xs">本地思考强度</Label>
        <Select
          value={settings.codexEffort}
          disabled={disabled || !selectedModel}
          onValueChange={(codexEffort) =>
            onSettings({
              codexEffort: codexEffort as Settings['codexEffort'],
            })
          }
        >
          <SelectTrigger size="sm" className="w-full">
            <SelectValue placeholder="读取可用强度…" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="default">
              模型默认
              {selectedModel ? `（${EFFORT_LABELS[selectedModel.defaultEffort]}）` : ''}
            </SelectItem>
            {selectedModel?.efforts.map((effort) => (
              <SelectItem key={effort} value={effort}>
                {EFFORT_LABELS[effort]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {error ? <p className="text-destructive text-[11px] leading-snug">{error}</p> : null}
    </div>
  );
}
