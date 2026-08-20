'use client';

import { useState } from 'react';
import { AuiIf, ComposerPrimitive, ThreadPrimitive } from '@assistant-ui/react';
import {
  ArrowDownIcon,
  CornerDownLeftIcon,
  PlayIcon,
  RotateCcwIcon,
  SquareIcon,
} from 'lucide-react';

import { GeneratingLine, MessageLine } from '@/components/thread/message-line';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Character } from '@/src/types';

export interface ThreadProps {
  characters: Character[];
  isRunning: boolean;
  error: string | null;
  turns: number;
  canForceSpeaker: boolean;
  onRun: (opts?: { speakerId?: string }) => void;
  onStop: () => void;
  onReset: () => void;
}

export function Thread({
  characters,
  isRunning,
  error,
  turns,
  canForceSpeaker,
  onRun,
  onStop,
  onReset,
}: ThreadProps) {
  // 'auto' = 交给调度策略；否则强制第一句由这个人说。
  const [forced, setForced] = useState('auto');

  const runWithForced = () =>
    onRun(!canForceSpeaker || forced === 'auto' ? undefined : { speakerId: forced });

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
            {({ message }) => <MessageLine message={message} />}
          </ThreadPrimitive.Messages>

          <AuiIf condition={(s) => s.thread.isRunning}>
            <GeneratingLine />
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
            <Button size="sm" onClick={runWithForced} disabled={isRunning || characters.length < 2}>
              <PlayIcon className="size-3.5" />
              生成 {turns} 句
            </Button>

            <Button size="sm" variant="outline" onClick={onStop} disabled={!isRunning}>
              <SquareIcon className="size-3.5" />停
            </Button>

            {canForceSpeaker ? (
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
            ) : null}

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
