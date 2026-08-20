'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import {
  useExternalStoreRuntime,
  type AppendMessage,
  type ThreadMessageLike,
} from '@assistant-ui/react';
import {
  DIRECTOR_ID,
  directorLine,
  type CodexRequest,
  type ModelBackend,
  type ScreenplayRequest,
  type TalkEvent,
  type TalkMode,
  type TalkRequest,
} from '@/lib/protocol';
import { hueMap, toMessage, type Entry } from '@/lib/talk-messages';
import type { Scene } from '@/src/types';

export type { Entry, LineMeta } from '@/lib/talk-messages';

/**
 * 生成参数。两条路可调的部分合在一起——mode 决定哪些字段真的会被发出去，
 * 见 run() 里的分支。
 */
export type RunSettings = Pick<
  TalkRequest,
  | 'turns'
  | 'policy'
  | 'model'
  | 'directorModel'
  | 'effort'
  | 'directorEffort'
  | 'temperature'
  | 'historyWindow'
> &
  Pick<ScreenplayRequest, 'beatTarget'> & {
    backend: ModelBackend;
    mode: TalkMode;
    codexModel?: string;
    codexEffort?: CodexRequest['codexEffort'];
  };

export interface UseTalkResult {
  runtime: ReturnType<typeof useExternalStoreRuntime>;
  entries: Entry[];
  isRunning: boolean;
  error: string | null;
  /** 继续生成。不带 note 就是纯续写。 */
  run: (opts?: { note?: string; speakerId?: string; turns?: number }) => void;
  stop: () => void;
  /** 清空台词，场景和参数保留。 */
  reset: () => void;
}

export function useTalk(
  scene: Scene,
  settings: RunSettings,
  onSceneReset?: () => void,
): UseTalkResult {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // run 里要读最新的 transcript，但不想让 run 的引用每次都变。
  const entriesRef = useRef<Entry[]>([]);
  entriesRef.current = entries;

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const sceneRef = useRef(scene);
  sceneRef.current = scene;

  const abortRef = useRef<AbortController | null>(null);

  const hues = useMemo(() => hueMap(scene), [scene]);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsRunning(false);
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setEntries([]);
    setError(null);
    setIsRunning(false);
    onSceneReset?.();
  }, [onSceneReset]);

  const run = useCallback((opts?: { note?: string; speakerId?: string; turns?: number }) => {
    if (abortRef.current) return; // 已经在跑了

    const note = opts?.note?.trim();
    const base = entriesRef.current;

    // 导演插话先落进 transcript，再连同它一起发给服务端。
    const withNote: Entry[] = note
      ? [...base, { line: directorLine(base.length, note), meta: null }]
      : base;

    if (note) setEntries(withNote);
    setError(null);
    setIsRunning(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const s = settingsRef.current;

    const common = {
      scene: sceneRef.current,
      transcript: withNote.map((e) => e.line),
      turns: opts?.turns ?? s.turns,
      historyWindow: s.historyWindow,
    };
    const apiCommon = {
      ...common,
      model: s.model,
      effort: s.effort,
      temperature: s.temperature,
    };

    // 三条路的事件流是同一套，只有请求体和端点不同。
    const local = s.backend === 'codex';
    const single = s.mode === 'single';
    const url = local ? '/api/codex' : single ? '/api/screenplay' : '/api/talk';
    const payload: TalkRequest | ScreenplayRequest | CodexRequest = local
      ? ({
          ...common,
          codexModel: s.codexModel,
          codexEffort: s.codexEffort,
        } satisfies CodexRequest)
      : single
        ? ({ ...apiCommon, beatTarget: s.beatTarget } satisfies ScreenplayRequest)
        : ({
            ...apiCommon,
            policy: s.policy,
            directorModel: s.directorModel,
            directorEffort: s.directorEffort,
            speakerId: opts?.speakerId,
          } satisfies TalkRequest);

    void (async () => {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          const detail = await res
            .json()
            .then((j: { error?: string }) => j.error)
            .catch(() => null);
          setError(detail ?? `请求失败：HTTP ${res.status}`);
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        // NDJSON：一行一个事件。行可能跨 chunk，所以留 buffer。
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const raw of lines) {
            if (!raw.trim()) continue;

            let event: TalkEvent;
            try {
              event = JSON.parse(raw) as TalkEvent;
            } catch {
              continue; // 半行或者脏数据，跳过
            }

            if (event.type === 'line-start') {
              // 先立一个空占位，用户立刻看到"谁要说话了"。
              //
              // 每次重试都会再来一条 line-start（同一个 index），所以这里必须
              // 幂等：已经有这个 index 的占位就把文本清空重来，不能再追加一条。
              // 否则重试会留下一串残句。
              const placeholder: Entry = {
                line: {
                  index: event.index,
                  speakerId: event.speakerId,
                  speakerName: event.speakerName,
                  text: '',
                  thought: null,
                  emotion: null,
                  action: null,
                  addressedTo: [],
                  wantsToEnd: false,
                },
                meta: event.meta,
                streaming: true,
              };
              setEntries((prev) => {
                const at = prev.findIndex((e) => e.streaming && e.line.index === event.index);
                if (at === -1) return [...prev, placeholder];
                const next = [...prev];
                next[at] = placeholder;
                return next;
              });
            } else if (event.type === 'line-delta') {
              setEntries((prev) =>
                prev.map((e) =>
                  e.streaming && e.line.index === event.index
                    ? { ...e, line: { ...e.line, text: e.line.text + event.delta } }
                    : e,
                ),
              );
            } else if (event.type === 'line') {
              // 用校验过的完整对象替换占位。找不到占位就直接追加——
              // 重试会让同一个 index 的 delta 重来，但 line 只会来一次。
              setEntries((prev) => {
                const at = prev.findIndex((e) => e.streaming && e.line.index === event.line.index);
                const settled: Entry = { line: event.line, meta: event.meta };
                if (at === -1) return [...prev, settled];
                const next = [...prev];
                next[at] = settled;
                return next;
              });
            } else if (event.type === 'line-drop') {
              // 这个 index 不会有台词了。把还在转圈的占位删掉——它只可能是占位，
              // 已经落定的台词不带 streaming。
              setEntries((prev) =>
                prev.filter((e) => !(e.streaming && e.line.index === event.index)),
              );
            } else if (event.type === 'error') {
              setError(event.message);
            }
          }
        }
      } catch (err) {
        // 主动 abort 不算错误。
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setIsRunning(false);
        }
      }
    })();
  }, []);

  const messages = useMemo(() => entries.map((e) => toMessage(e, hues)), [entries, hues]);

  const onNew = useCallback(
    async (message: AppendMessage) => {
      const text = message.content
        .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
        .map((p) => p.text)
        .join('\n')
        .trim();
      if (!text) return;
      run({ note: text });
    },
    [run],
  );

  const runtime = useExternalStoreRuntime<ThreadMessageLike>({
    messages,
    isRunning,
    convertMessage: (m) => m,
    onNew,
    onCancel: async () => stop(),
  });

  return { runtime, entries, isRunning, error, run, stop, reset };
}

export { DIRECTOR_ID };
