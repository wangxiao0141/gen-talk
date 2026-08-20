'use client';

import { PlusIcon } from 'lucide-react';

import { CharacterCard } from '@/components/control-panel/character-card';
import { Button } from '@/components/ui/button';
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
import { Textarea } from '@/components/ui/textarea';
import { PRESETS } from '@/lib/presets';
import type { Character, Scene } from '@/src/types';

export function SceneEditorPanel({
  scene,
  onScene,
  presetId,
  onPreset,
  locked,
}: {
  scene: Scene;
  onScene: (patch: Partial<Scene>) => void;
  presetId: string;
  onPreset: (id: string) => void;
  locked: boolean;
}) {
  const hueStep = 360 / Math.max(scene.characters.length, 1);

  const patchCharacter = (index: number, patch: Partial<Character>) => {
    const characters = [...scene.characters];
    const current = characters[index];
    if (!current) return;
    characters[index] = { ...current, ...patch };
    onScene({ characters });
  };

  const addCharacter = () => {
    const number = scene.characters.length + 1;
    onScene({
      characters: [
        ...scene.characters,
        { id: `role${number}`, name: `角色 ${number}`, persona: '', goal: '' },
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
          onChange={(event) => onScene({ [key]: event.target.value })}
          className="h-8 text-xs"
        />
      ) : (
        <Textarea
          rows={rows}
          value={scene[key] ?? ''}
          placeholder={placeholder}
          disabled={locked}
          onChange={(event) => onScene({ [key]: event.target.value })}
          className="min-h-0 text-xs leading-relaxed"
        />
      )}
    </div>
  );

  return (
    <ScrollArea className="h-full">
      <div className="space-y-4 px-4 py-4">
        <div className="space-y-1.5">
          <Label className="text-xs">预设场景</Label>
          <Select value={presetId} disabled={locked} onValueChange={onPreset}>
            <SelectTrigger size="sm" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRESETS.map((preset) => (
                <SelectItem key={preset.id} value={preset.id}>
                  {preset.scene.title ?? preset.id}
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
          <Label className="text-xs">角色（{scene.characters.length}）</Label>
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
          {scene.characters.map((character, index) => (
            <CharacterCard
              key={index}
              character={character}
              index={index}
              hue={Math.round((index * hueStep + 25) % 360)}
              disabled={locked}
              onChange={(patch) => patchCharacter(index, patch)}
              onRemove={() =>
                onScene({
                  characters: scene.characters.filter((_, itemIndex) => itemIndex !== index),
                })
              }
            />
          ))}
        </div>

        {scene.characters.length < 2 ? (
          <p className="text-destructive text-[11px]">至少要两个角色才能对话。</p>
        ) : null}
      </div>
    </ScrollArea>
  );
}
