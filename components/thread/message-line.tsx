'use client';

import type { CSSProperties } from 'react';
import type { MessageState } from '@assistant-ui/react';
import { ChevronRightIcon } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import type { LineMeta } from '@/lib/use-talk';

const POLICY_LABEL: Record<string, string> = {
  director: '导演调度',
  bidding: '竞价',
  'round-robin': '轮流',
};

function lineMetaOf(message: MessageState): LineMeta | null {
  const custom = message.metadata?.custom as unknown as LineMeta | undefined;
  return custom?.speakerId ? custom : null;
}

function textOf(message: MessageState): string {
  return message.content
    .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
    .map((part) => part.text)
    .join('\n');
}

function DirectorNote({ text }: { text: string }) {
  return (
    <div className="my-4 flex justify-center">
      <div className="border-muted-foreground/30 bg-muted/40 text-muted-foreground max-w-[80%] rounded-lg border border-dashed px-3 py-2 text-sm">
        <span className="mr-2 text-xs font-medium tracking-wide uppercase opacity-70">导演</span>
        {text}
      </div>
    </div>
  );
}

function CharacterLine({ meta, text }: { meta: LineMeta; text: string }) {
  const hue = { '--speaker-hue': `${meta.hue}` } as CSSProperties;

  return (
    <div className="group/line py-2" style={hue}>
      {meta.reason ? (
        <div className="text-muted-foreground/70 mb-1.5 pl-11 text-xs">
          <span className="opacity-60">
            [{meta.policy ? (POLICY_LABEL[meta.policy] ?? meta.policy) : '调度'}]
          </span>{' '}
          {meta.reason}
        </div>
      ) : null}

      <div className="flex gap-3">
        <div
          className="speaker-dot mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-medium text-white"
          aria-hidden
        >
          {meta.speakerName.slice(0, 1)}
        </div>

        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="speaker-name text-sm font-semibold">{meta.speakerName}</span>
            {meta.emotion ? (
              <span className="text-muted-foreground text-xs">· {meta.emotion}</span>
            ) : null}
            {meta.wantsToEnd ? (
              <Badge variant="outline" className="text-[10px]">
                想收场
              </Badge>
            ) : null}
            {meta.model ? (
              <span className="text-muted-foreground/50 ml-auto font-mono text-[10px]">
                {meta.model}
              </span>
            ) : null}
          </div>

          <div className="speaker-tint rounded-lg border px-3 py-2">
            {meta.action ? (
              <span className="text-muted-foreground mr-1.5 text-sm italic">（{meta.action}）</span>
            ) : null}
            <span className="text-[15px] leading-relaxed whitespace-pre-wrap">{text}</span>
          </div>

          {meta.thought ? (
            <Collapsible>
              <CollapsibleTrigger className="text-muted-foreground hover:text-foreground group/th mt-1 flex items-center gap-1 text-xs transition-colors">
                <ChevronRightIcon className="size-3 transition-transform group-data-[state=open]/th:rotate-90" />
                心里想的
              </CollapsibleTrigger>
              <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
                <div className="text-muted-foreground border-muted-foreground/30 mt-1 border-l-2 pl-3 text-sm italic">
                  {meta.thought}
                </div>
              </CollapsibleContent>
            </Collapsible>
          ) : null}

          {meta.intent ? (
            <div className="text-muted-foreground/60 mt-1 text-xs">目的：{meta.intent}</div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function MessageLine({ message }: { message: MessageState }) {
  const meta = lineMetaOf(message);
  const text = textOf(message);

  if (!meta) return <div className="py-2 text-sm whitespace-pre-wrap">{text}</div>;
  return meta.kind === 'director' ? (
    <DirectorNote text={text} />
  ) : (
    <CharacterLine meta={meta} text={text} />
  );
}

export function GeneratingLine() {
  return (
    <div className="text-muted-foreground flex items-center gap-2 py-3 pl-11 text-sm">
      <span className="flex gap-1">
        <span className="bg-muted-foreground/60 size-1.5 animate-bounce rounded-full [animation-delay:-0.3s]" />
        <span className="bg-muted-foreground/60 size-1.5 animate-bounce rounded-full [animation-delay:-0.15s]" />
        <span className="bg-muted-foreground/60 size-1.5 animate-bounce rounded-full" />
      </span>
      正在生成
    </div>
  );
}
