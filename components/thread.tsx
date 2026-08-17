'use client';

import { useState } from 'react';
import {
  AuiIf,
  ComposerPrimitive,
  ThreadPrimitive,
  type MessageState,
} from '@assistant-ui/react';
import {
  ArrowDownIcon,
  ChevronRightIcon,
  CornerDownLeftIcon,
  PlayIcon,
  RotateCcwIcon,
  SquareIcon,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { LineMeta } from '@/lib/use-talk';
import type { Character } from '@/src/types';

const POLICY_LABEL: Record<string, string> = {
  director: '导演调度',
  bidding: '竞价',
  'round-robin': '轮流',
};

/** 从 message 里取出我们塞进去的角色信息。 */
function lineMetaOf(message: MessageState): LineMeta | null {
  // metadata.custom 是 Record<string, unknown>，和 LineMeta 没有结构重叠，
  // 必须先过 unknown 再断言。下面的 speakerId 检查兜住运行时。
  const custom = message.metadata?.custom as unknown as LineMeta | undefined;
  return custom?.speakerId ? custom : null;
}

function textOf(message: MessageState): string {
  return message.content
    .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
    .map((p) => p.text)
    .join('\n');
}

/** 导演插话：居中、虚线框，和角色台词明显区分。 */
function DirectorNote({ text }: { text: string }) {
  return (
    <div className="my-4 flex justify-center">
      <div className="border-muted-foreground/30 bg-muted/40 text-muted-foreground max-w-[80%] rounded-lg border border-dashed px-3 py-2 text-sm">
        <span className="mr-2 text-xs font-medium tracking-wide uppercase opacity-70">
          导演
        </span>
        {text}
      </div>
    </div>
  );
}

function CharacterLine({
  meta,
  text,
}: {
  meta: LineMeta;
  text: string;
}) {
  const hue = { '--speaker-hue': `${meta.hue}` } as React.CSSProperties;

  return (
    <div className="group/line py-2" style={hue}>
      {/* 调度理由：为什么轮到这个人说话。 */}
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
            <span className="speaker-name text-sm font-semibold">
              {meta.speakerName}
            </span>
            {meta.emotion ? (
              <span className="text-muted-foreground text-xs">
                · {meta.emotion}
              </span>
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
              <span className="text-muted-foreground mr-1.5 text-sm italic">
                （{meta.action}）
              </span>
            ) : null}
            <span className="text-[15px] leading-relaxed whitespace-pre-wrap">
              {text}
            </span>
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
            <div className="text-muted-foreground/60 mt-1 text-xs">
              目的：{meta.intent}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Line({ message }: { message: MessageState }) {
  const meta = lineMetaOf(message);
  const text = textOf(message);

  if (!meta) {
    // 理论上到不了这里：所有消息都是我们自己造的。留个兜底。
    return <div className="py-2 text-sm whitespace-pre-wrap">{text}</div>;
  }

  return meta.kind === 'director' ? (
    <DirectorNote text={text} />
  ) : (
    <CharacterLine meta={meta} text={text} />
  );
}

function Generating() {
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

export interface ThreadProps {
  characters: Character[];
  isRunning: boolean;
  error: string | null;
  turns: number;
  onRun: (opts?: { speakerId?: string }) => void;
  onStop: () => void;
  onReset: () => void;
}

export function Thread({
  characters,
  isRunning,
  error,
  turns,
  onRun,
  onStop,
  onReset,
}: ThreadProps) {
  // 'auto' = 交给调度策略；否则强制第一句由这个人说。
  const [forced, setForced] = useState('auto');

  const runWithForced = () =>
    onRun(forced === 'auto' ? undefined : { speakerId: forced });

  return (
    <ThreadPrimitive.Root className="flex h-full flex-col overflow-hidden">
      <ThreadPrimitive.Viewport className="flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto max-w-3xl">
          <AuiIf condition={(s) => s.thread.messages.length === 0}>
            <div className="text-muted-foreground py-20 text-center text-sm">
              还没有台词。点「生成 {turns} 句」开场，
              <br />
              或者在下面写一句导演指令再开始。
            </div>
          </AuiIf>

          <ThreadPrimitive.Messages>
            {({ message }) => <Line message={message} />}
          </ThreadPrimitive.Messages>

          <AuiIf condition={(s) => s.thread.isRunning}>
            <Generating />
          </AuiIf>
        </div>
      </ThreadPrimitive.Viewport>

      <div className="relative">
        <ThreadPrimitive.ScrollToBottom asChild>
          <Button
            variant="outline"
            size="icon"
            className="absolute -top-12 left-1/2 size-8 -translate-x-1/2 rounded-full shadow-md disabled:invisible"
            aria-label="滚到最新"
          >
            <ArrowDownIcon className="size-4" />
          </Button>
        </ThreadPrimitive.ScrollToBottom>
      </div>

      <div className="bg-background border-t px-4 py-3">
        <div className="mx-auto max-w-3xl space-y-2">
          {error ? (
            <div className="border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm">
              {error}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={runWithForced}
              disabled={isRunning || characters.length < 2}
            >
              <PlayIcon className="size-3.5" />
              生成 {turns} 句
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={onStop}
              disabled={!isRunning}
            >
              <SquareIcon className="size-3.5" />
              停
            </Button>

            <Select value={forced} onValueChange={setForced}>
              <SelectTrigger size="sm" className="w-[150px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">下一句：自动</SelectItem>
                {characters.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    下一句：{c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              size="sm"
              variant="ghost"
              className="ml-auto"
              onClick={onReset}
              disabled={isRunning}
            >
              <RotateCcwIcon className="size-3.5" />
              清空
            </Button>
          </div>

          <ComposerPrimitive.Root className="focus-within:ring-ring/40 flex items-end gap-2 rounded-lg border px-3 py-2 transition-shadow focus-within:ring-2">
            <ComposerPrimitive.Input
              rows={1}
              placeholder="以导演身份插一句话，回车发送（角色会当场外指令读）"
              submitMode="enter"
              className="placeholder:text-muted-foreground max-h-32 flex-1 resize-none bg-transparent text-sm outline-none disabled:opacity-50"
            />
            <AuiIf condition={(s) => !s.thread.isRunning}>
              <ComposerPrimitive.Send asChild>
                <Button size="icon" className="size-8 shrink-0">
                  <CornerDownLeftIcon className="size-3.5" />
                </Button>
              </ComposerPrimitive.Send>
            </AuiIf>
            <AuiIf condition={(s) => s.thread.isRunning}>
              <ComposerPrimitive.Cancel asChild>
                <Button size="icon" variant="outline" className="size-8 shrink-0">
                  <SquareIcon className="size-3.5" />
                </Button>
              </ComposerPrimitive.Cancel>
            </AuiIf>
          </ComposerPrimitive.Root>

          <p className="text-muted-foreground/60 text-center text-xs">
            导演插话会进 transcript，角色下一句能看到
          </p>
        </div>
      </div>
    </ThreadPrimitive.Root>
  );
}
