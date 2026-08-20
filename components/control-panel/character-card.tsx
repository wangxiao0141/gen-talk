'use client';

import { ChevronRightIcon, Trash2Icon } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { Character } from '@/src/types';

export function CharacterCard({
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
        onChange={(event) => onChange({ [key]: event.target.value })}
        className="min-h-0 text-xs leading-relaxed"
      />
    </div>
  );

  return (
    <Collapsible className="rounded-lg border" style={{ ['--speaker-hue' as string]: `${hue}` }}>
      <CollapsibleTrigger className="group/c hover:bg-accent/50 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors">
        <ChevronRightIcon className="text-muted-foreground size-3.5 shrink-0 transition-transform group-data-[state=open]/c:rotate-90" />
        <span className="speaker-dot size-2 shrink-0 rounded-full" aria-hidden />
        <span className="truncate text-sm font-medium">
          {character.name || `角色 ${index + 1}`}
        </span>
        <code className="text-muted-foreground/60 truncate text-[10px]">{character.id}</code>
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
                onChange={(event) => onChange({ name: event.target.value })}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">id</Label>
              <Input
                value={character.id}
                disabled={disabled}
                onChange={(event) => onChange({ id: event.target.value })}
                className="h-8 font-mono text-xs"
              />
            </div>
          </div>

          {field('persona', '人设', '他是谁，多大，什么性格')}
          {field('goal', '私心（只有他和导演知道）', '他在这场戏里要什么')}
          {field('voice', '说话方式', '口头禅、语速、用词习惯', 2)}
          {field('publicProfile', '别人眼中的他（留空 = 等同人设）', '其他角色只知道这些', 2)}

          <div className="space-y-1.5">
            <Label className="text-xs">只有他知道的事（一行一条）</Label>
            <Textarea
              rows={3}
              value={(character.secrets ?? []).join('\n')}
              placeholder="每行一条秘密"
              disabled={disabled}
              onChange={(event) =>
                onChange({
                  secrets: event.target.value
                    .split('\n')
                    .map((secret) => secret.trim())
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
