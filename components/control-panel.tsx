'use client';

import { ChevronRightIcon, PlusIcon, Trash2Icon } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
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
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  EFFORTS,
  MODES,
  POLICIES,
  effortWarning,
  modelHint,
  type Settings,
} from '@/lib/settings';
import { PRESETS } from '@/lib/presets';
// 零依赖的常量文件，不会把 AI SDK 拖进客户端 chunk。见 src/limits.ts。
import { MAX_BEAT_LINES } from '@/src/limits';
import type { Character, Effort, ModelId, Scene } from '@/src/types';

/** 一行「标签 + 滑块 + 当前值」。 */
function SliderRow({
  label,
  value,
  display,
  min,
  max,
  step = 1,
  hint,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step?: number;
  hint?: string;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="text-xs">{label}</Label>
        <span className="text-muted-foreground font-mono text-xs">
          {display}
        </span>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={([v]) => onChange(v ?? min)}
      />
      {hint ? (
        <p className="text-muted-foreground/60 text-[11px] leading-snug">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function ModelSelect({
  label,
  value,
  models,
  disabled,
  onChange,
}: {
  label: string;
  value: ModelId;
  models: readonly ModelId[];
  disabled?: boolean;
  onChange: (v: ModelId) => void;
}) {
  const hint = modelHint(value);
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(v) => onChange(v as ModelId)}
      >
        <SelectTrigger size="sm" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {models.map((m) => {
            const speed = modelHint(m);
            return (
              <SelectItem key={m} value={m} className="font-mono text-xs">
                {m}
                {speed ? (
                  <span className="text-muted-foreground/60 ml-2 font-sans text-[10px]">
                    {speed}
                  </span>
                ) : null}
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
      {hint ? (
        <p className="text-muted-foreground/60 text-[11px] leading-snug">
          实测单次 {hint}
        </p>
      ) : null}
    </div>
  );
}

/** 思考强度选择器。带上"不指定反而更慢"的提示。 */
function EffortSelect({
  label,
  value,
  model,
  disabled,
  onChange,
}: {
  label: string;
  value: Effort;
  model: ModelId;
  disabled?: boolean;
  onChange: (v: Effort) => void;
}) {
  const warning = effortWarning(model, value);
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(v) => onChange(v as Effort)}
      >
        <SelectTrigger size="sm" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {EFFORTS.map((e) => (
            <SelectItem key={e.value} value={e.value}>
              {e.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {warning ? (
        <p className="text-[11px] leading-snug text-amber-600 dark:text-amber-500">
          {warning}
        </p>
      ) : null}
    </div>
  );
}

function CharacterCard({
  character,
  index,
  hue,
  disabled,
  onChange,
  onRemove,
}: {
  character: Character;
  index: number;
  hue: number;
  disabled?: boolean;
  onChange: (patch: Partial<Character>) => void;
  onRemove: () => void;
}) {
  const field = (
    key: 'persona' | 'goal' | 'voice' | 'publicProfile',
    label: string,
    placeholder: string,
    rows = 3,
  ) => (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Textarea
        rows={rows}
        value={character[key] ?? ''}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => onChange({ [key]: e.target.value })}
        className="min-h-0 text-xs leading-relaxed"
      />
    </div>
  );

  return (
    <Collapsible
      className="rounded-lg border"
      style={{ ['--speaker-hue' as string]: `${hue}` }}
    >
      <CollapsibleTrigger className="group/c hover:bg-accent/50 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors">
        <ChevronRightIcon className="text-muted-foreground size-3.5 shrink-0 transition-transform group-data-[state=open]/c:rotate-90" />
        <span
          className="speaker-dot size-2 shrink-0 rounded-full"
          aria-hidden
        />
        <span className="truncate text-sm font-medium">
          {character.name || `角色 ${index + 1}`}
        </span>
        <code className="text-muted-foreground/60 truncate text-[10px]">
          {character.id}
        </code>
        {character.secrets?.length ? (
          <Badge variant="secondary" className="ml-auto shrink-0 text-[10px]">
            {character.secrets.length} 个秘密
          </Badge>
        ) : null}
      </CollapsibleTrigger>

      <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
        <div className="space-y-3 border-t px-3 py-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label className="text-xs">名字</Label>
              <Input
                value={character.name}
                disabled={disabled}
                onChange={(e) => onChange({ name: e.target.value })}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">id</Label>
              <Input
                value={character.id}
                disabled={disabled}
                onChange={(e) => onChange({ id: e.target.value })}
                className="h-8 font-mono text-xs"
              />
            </div>
          </div>

          {field('persona', '人设', '他是谁，多大，什么性格')}
          {field('goal', '私心（只有他和导演知道）', '他在这场戏里要什么')}
          {field('voice', '说话方式', '口头禅、语速、用词习惯', 2)}
          {field(
            'publicProfile',
            '别人眼中的他（留空 = 等同人设）',
            '其他角色只知道这些',
            2,
          )}

          <div className="space-y-1.5">
            <Label className="text-xs">只有他知道的事（一行一条）</Label>
            <Textarea
              rows={3}
              value={(character.secrets ?? []).join('\n')}
              placeholder="每行一条秘密"
              disabled={disabled}
              onChange={(e) =>
                onChange({
                  secrets: e.target.value
                    .split('\n')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="min-h-0 text-xs leading-relaxed"
            />
          </div>

          <Button
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={onRemove}
            className="text-destructive hover:text-destructive w-full"
          >
            <Trash2Icon className="size-3.5" />
            删掉这个角色
          </Button>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export interface ControlPanelProps {
  models: readonly ModelId[];
  settings: Settings;
  onSettings: (patch: Partial<Settings>) => void;
  scene: Scene;
  onScene: (patch: Partial<Scene>) => void;
  presetId: string;
  onPreset: (id: string) => void;
  /** 已经生成了台词。改场景会和已有台词不一致，所以锁住。 */
  locked: boolean;
  disabled: boolean;
}

export function ControlPanel({
  models,
  settings,
  onSettings,
  scene,
  onScene,
  presetId,
  onPreset,
  locked,
  disabled,
}: ControlPanelProps) {
  const hueStep = 360 / Math.max(scene.characters.length, 1);

  const patchCharacter = (i: number, patch: Partial<Character>) => {
    const next = [...scene.characters];
    const current = next[i];
    if (!current) return;
    next[i] = { ...current, ...patch };
    onScene({ characters: next });
  };

  const addCharacter = () => {
    const n = scene.characters.length + 1;
    onScene({
      characters: [
        ...scene.characters,
        {
          id: `role${n}`,
          name: `角色 ${n}`,
          persona: '',
          goal: '',
        },
      ],
    });
  };

  const sceneField = (
    key: 'title' | 'premise' | 'setting' | 'topic',
    label: string,
    placeholder: string,
    rows: number,
  ) => (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      {rows === 1 ? (
        <Input
          value={scene[key] ?? ''}
          placeholder={placeholder}
          disabled={locked}
          onChange={(e) => onScene({ [key]: e.target.value })}
          className="h-8 text-xs"
        />
      ) : (
        <Textarea
          rows={rows}
          value={scene[key] ?? ''}
          placeholder={placeholder}
          disabled={locked}
          onChange={(e) => onScene({ [key]: e.target.value })}
          className="min-h-0 text-xs leading-relaxed"
        />
      )}
    </div>
  );

  return (
    <Tabs defaultValue="run" className="flex h-full flex-col gap-0">
      <div className="px-4 pt-4">
        <TabsList className="w-full">
          <TabsTrigger value="run">运行</TabsTrigger>
          <TabsTrigger value="scene">场景</TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="run" className="min-h-0 flex-1">
        <ScrollArea className="h-full">
          <div className="space-y-5 px-4 py-4">
            <div className="space-y-1.5">
              <Label className="text-xs">产出方式</Label>
              <Select
                value={settings.mode}
                disabled={disabled}
                onValueChange={(v) => onSettings({ mode: v as Settings['mode'] })}
              >
                <SelectTrigger size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODES.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-muted-foreground/60 text-[11px] leading-snug">
                {MODES.find((m) => m.value === settings.mode)?.hint}
              </p>
            </div>

            <Separator />

            {settings.mode === 'multi' ? (
              <>
                <div className="space-y-1.5">
                  <Label className="text-xs">调度策略</Label>
                  <Select
                    value={settings.policy}
                    disabled={disabled}
                    onValueChange={(v) =>
                      onSettings({ policy: v as Settings['policy'] })
                    }
                  >
                    <SelectTrigger size="sm" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {POLICIES.map((p) => (
                        <SelectItem key={p.value} value={p.value}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-muted-foreground/60 text-[11px] leading-snug">
                    {POLICIES.find((p) => p.value === settings.policy)?.hint}
                  </p>
                </div>

                <Separator />
              </>
            ) : null}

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

            {settings.mode === 'multi' && settings.policy === 'director' ? (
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

            {settings.mode === 'single' ? (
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

            <SliderRow
              label="喂给角色的历史"
              value={settings.historyWindow}
              display={
                settings.historyWindow === 0
                  ? '全部'
                  : `最近 ${settings.historyWindow} 句`
              }
              min={0}
              max={30}
              hint="0 = 全部。调小能省 token，但角色会忘事"
              disabled={disabled}
              onChange={(historyWindow) => onSettings({ historyWindow })}
            />
          </div>
        </ScrollArea>
      </TabsContent>

      <TabsContent value="scene" className="min-h-0 flex-1">
        <ScrollArea className="h-full">
          <div className="space-y-4 px-4 py-4">
            <div className="space-y-1.5">
              <Label className="text-xs">预设场景</Label>
              <Select value={presetId} disabled={locked} onValueChange={onPreset}>
                <SelectTrigger size="sm" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRESETS.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.scene.title ?? p.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {locked ? (
              <p className="border-muted-foreground/30 text-muted-foreground rounded-md border border-dashed px-3 py-2 text-[11px] leading-snug">
                已经有台词了，场景锁住了。清空台词才能改。
              </p>
            ) : null}

            <Separator />

            {sceneField('title', '标题', '这场戏叫什么', 1)}
            {sceneField('premise', '前置剧情', '这场对话之前发生了什么', 5)}
            {sceneField('setting', '场景', '时间、地点、氛围', 2)}
            {sceneField('topic', '议题', '这场讨论围绕什么', 1)}

            <Separator />

            <div className="flex items-center justify-between">
              <Label className="text-xs">
                角色（{scene.characters.length}）
              </Label>
              <Button
                variant="ghost"
                size="sm"
                disabled={locked}
                onClick={addCharacter}
                className="h-7 text-xs"
              >
                <PlusIcon className="size-3" />
                加一个
              </Button>
            </div>

            <div className="space-y-2">
              {scene.characters.map((c, i) => (
                <CharacterCard
                  key={i}
                  character={c}
                  index={i}
                  hue={Math.round((i * hueStep + 25) % 360)}
                  disabled={locked}
                  onChange={(patch) => patchCharacter(i, patch)}
                  onRemove={() =>
                    onScene({
                      characters: scene.characters.filter((_, j) => j !== i),
                    })
                  }
                />
              ))}
            </div>

            {scene.characters.length < 2 ? (
              <p className="text-destructive text-[11px]">
                至少要两个角色才能对话。
              </p>
            ) : null}
          </div>
        </ScrollArea>
      </TabsContent>
    </Tabs>
  );
}
