import { Output, streamText, type LanguageModel } from 'ai';
import {
  DEFAULT_MODEL,
  effortOptions,
  resolveModel,
  type Effort,
  type ModelId,
} from './model';
import { DEFAULT_BEAT_TARGET, MAX_BEAT_LINES } from './limits';
import { beatLineSchema, beatSchema, type BeatLineOutput } from './schema';
import { beatPrompt, screenwriterInstructions } from './screenplay-prompt';
import {
  RefusalError,
  RetryableError,
  looksLikeRefusal,
  withParseRetry,
} from './retry';
import type {
  Character,
  ConversationState,
  DialogueLine,
  Scene,
} from './types';

// 数值上限放在零依赖的 limits.ts：面板要用它们当滑块范围，不能顺着这里
// 把 AI SDK 拖进浏览器 chunk。
export { DEFAULT_BEAT_TARGET, MAX_BEAT_LINES } from './limits';

/**
 * 一句台词的调度信息。字段和多 agent 那条路的 TurnMeta 对齐，
 * 这样 UI 和 NDJSON 协议两边不用分叉。
 */
export interface BeatLineMeta {
  policy: 'screenplay';
  /** 这一段整体的安排。同一段里的每句话共享同一个值。 */
  reason: string | null;
  /** 这一句要达到什么目的。模型自己给的。 */
  intent: string | null;
  model: ModelId;
}

/** 一整段的调试信息。 */
export interface BeatMeta {
  policy: 'screenplay';
  /** 这一段整体的安排，模型自己写的。 */
  plan: string | null;
  /** 要了几句。 */
  target: number;
  /** 实际产出几句。可能少于 target：走到自然停顿处收了，或者被截断救回来一部分。 */
  produced: number;
  model: ModelId;
}

export interface ScreenplayOptions {
  scene: Scene;
  /** 默认 claude-sonnet-5 那一档，跟多 agent 那条路共用默认值。 */
  model?: ModelId;
  effort?: Effort;
  /** 一次调用的目标句数，默认 6，上限 MAX_BEAT_LINES。 */
  beatTarget?: number;
  /** 默认 0.9。 */
  temperature?: number;
  /** 传输层重试次数，默认 4（端点偶发 empty response）。 */
  maxRetries?: number;
  /**
   * 解析失败/拒演的重试次数（含第一次），默认 3。
   * 只在"一句都没成"的时候才会真的重试，见 streamBeat。
   */
  parseAttempts?: number;
  onRetry?: (error: Error, attempt: number) => void;
  /** 喂给模型的历史条数，默认全部。 */
  historyWindow?: number;
}

export interface BeatHooks {
  /** 某句的说话人已经定了，台词还没开始长。UI 用来立占位。 */
  onLineStart?: (
    info: { index: number; speaker: Character; meta: BeatLineMeta },
  ) => void;
  /** 某句的 text 长出一截。 */
  onDelta?: (info: { index: number; delta: string }) => void;
  /** 某句写完并通过校验。带完整字段。 */
  onLine?: (line: DialogueLine, meta: BeatLineMeta) => void;
  /**
   * 这个 index 立了占位但最终没有台词，调用方应该把它撤掉。
   *
   * onLineStart 是在台词还没写完时就发的，那会儿还不知道它能不能过校验。
   * 一次调用写好几句，中间某句要是 speakerId 填错，它和它后面已经立了占位的句子
   * 都不会有 onLine——不撤的话界面上会永久留着一条转圈的半截台词。
   */
  onLineDrop?: (info: { index: number }) => void;
}

/** 流式过程中拿到的半成品。字段都可能还没出现或者只出现了一半。 */
type PartialLine = Partial<Record<keyof BeatLineOutput, unknown>>;

/**
 * 单 agent 群戏。
 *
 * 和 Conversation 的关系：两者产出同一种 DialogueLine，ConversationState 也通用，
 * 所以可以互相 dump/restore——先用这条路快速铺开一段，再切到多 agent 那条路
 * 逐句打磨，是可行的。
 *
 * 取舍写在 screenplay-prompt.ts 顶上：这条路每句的调用次数从 2 降到 ~1/N，
 * 能做跨句的呼应和抢话；代价是信息隔离从架构保证降级成提示词约束。
 */
export class Screenplay {
  readonly scene: Scene;
  private transcript: DialogueLine[] = [];

  private readonly modelId: ModelId;
  private readonly model: LanguageModel;
  private readonly effort: Effort | undefined;
  private readonly beatTarget: number;
  private readonly temperature: number;
  private readonly historyWindow: number | undefined;
  private readonly maxRetries: number;
  private readonly parseAttempts: number;
  private readonly onRetry: ((error: Error, attempt: number) => void) | undefined;

  constructor(options: ScreenplayOptions) {
    const { scene } = options;
    if (scene.characters.length < 2) {
      throw new Error('至少需要两个角色才能对话');
    }
    const ids = new Set(scene.characters.map((c) => c.id));
    if (ids.size !== scene.characters.length) {
      throw new Error('角色 id 有重复');
    }

    this.scene = scene;
    this.modelId = options.model ?? DEFAULT_MODEL;
    this.model = resolveModel(this.modelId);
    this.effort = options.effort;
    this.beatTarget = clamp(options.beatTarget ?? DEFAULT_BEAT_TARGET);
    this.temperature = options.temperature ?? 0.9;
    this.historyWindow = options.historyWindow;
    this.maxRetries = options.maxRetries ?? 4;
    this.parseAttempts = options.parseAttempts ?? 3;
    this.onRetry = options.onRetry;
  }

  get lines(): readonly DialogueLine[] {
    return this.transcript;
  }

  /** 上一句里有人想收场。 */
  get shouldEnd(): boolean {
    return this.transcript.at(-1)?.wantsToEnd ?? false;
  }

  /**
   * 生成下一段。这是这条路的核心 API：一次调用推进一整段，说话人由模型自己挑。
   *
   * @param target 这一段要几句，默认用构造时的 beatTarget，上限 MAX_BEAT_LINES。
   */
  async nextBeat(
    target?: number,
    hooks?: BeatHooks,
  ): Promise<{ lines: DialogueLine[]; meta: BeatMeta }> {
    const want = clamp(target ?? this.beatTarget);

    const { lines, plan } = await withParseRetry(
      () => this.streamBeat(want, hooks),
      this.parseAttempts,
      this.onRetry,
    );

    this.transcript.push(...lines);

    return {
      lines,
      meta: {
        policy: 'screenplay',
        plan,
        target: want,
        produced: lines.length,
        model: this.modelId,
      },
    };
  }

  /**
   * 一次调用，边流边封。
   *
   * 封（seal）的时机是关键：structured output 里第 i 个元素只有在第 i+1 个开始写
   * 的时候才算写完，所以流式过程中只封到 length-1，最后一个等 result.output。
   * 这样 UI 能在整段还没写完的时候就拿到前面几句的完整字段（thought/emotion），
   * 而不是憋到最后一起蹦出来。
   *
   * 失败处理：只要已经封住至少一句，就不当失败——把已有的返回，让上层照常用。
   * 一句都没封住才抛出去让 withParseRetry 重试。这和 Conversation.run 里
   * "某句失败不丢整场"是同一个取舍。
   */
  private async streamBeat(
    target: number,
    hooks?: BeatHooks,
  ): Promise<{ lines: DialogueLine[]; plan: string | null }> {
    const base = this.transcript.length;
    const lineSchema = beatLineSchema(this.scene.characters);

    const sealed: DialogueLine[] = [];
    let plan: string | null = null;

    // 已经发过 onLineStart 的下标，和已经推过多少字符。重试时这两个会重置，
    // UI 那边靠 index 覆盖占位，所以重来一遍是安全的。
    const started = new Set<number>();
    const sentLen = new Map<number, number>();

    /**
     * 把一个原始元素校验、落盘、回调。返回 false 表示这一段就到这儿了
     * （校验不过、拒演、或者有人想收场）。
     */
    const seal = (raw: unknown): boolean => {
      const parsed = lineSchema.safeParse(raw);
      // 校验不过说明这个元素是残的（截断），后面的也别要了。
      if (!parsed.success) return false;

      const out = parsed.data;

      // 空台词能过 schema（z.string() 不管长度），但它不是一句话。当残件处理。
      if (!out.text.trim()) return false;

      // schema 校验管不了内容：模型可能规规矩矩填好 JSON，但 text 里写的是
      // "我不能扮演"。第一句就这样等于这次白跑，抛出去重试；后面才出现的话
      // 就在这儿收住，前面几句照常留着。
      if (looksLikeRefusal(out.text)) {
        if (sealed.length === 0) throw new RefusalError(out.text);
        return false;
      }

      const meta: BeatLineMeta = {
        policy: 'screenplay',
        reason: plan,
        intent: out.intent,
        model: this.modelId,
      };

      const line = this.toDialogueLine(normalizeNulls(out), base + sealed.length);
      sealed.push(line);
      hooks?.onLine?.(line, meta);

      // 到量了，或者有人想收场。
      return sealed.length < target && !out.wantsToEnd;
    };

    /** 把半成品里的说话人和 text 增量推给 UI。 */
    const emitProgress = (partial: PartialLine[], from: number) => {
      for (let i = from; i < partial.length; i++) {
        const el = partial[i];
        if (!el) continue;

        const speakerId = typeof el.speakerId === 'string' ? el.speakerId : null;
        const text = typeof el.text === 'string' ? el.text : null;

        if (!started.has(i) && speakerId) {
          // 等到 intent 或 text 出现才认这个 speakerId：在它之后的字段一旦开始写，
          // 说明 speakerId 这个字符串已经收尾了。否则可能拿到 "lin" 这种半截值，
          // 恰好撞上另一个角色 id 就会先立错名字再改。
          const settled =
            typeof el.intent === 'string' || typeof el.text === 'string';
          if (!settled) continue;

          const speaker = this.scene.characters.find((c) => c.id === speakerId);
          if (!speaker) continue; // 半截或者瞎编的 id，等校验那步处理

          started.add(i);
          hooks?.onLineStart?.({
            index: base + i,
            speaker,
            meta: {
              policy: 'screenplay',
              reason: plan,
              intent: typeof el.intent === 'string' ? el.intent : null,
              model: this.modelId,
            },
          });
        }

        if (text !== null && started.has(i)) {
          const sent = sentLen.get(i) ?? 0;
          if (text.length > sent) {
            hooks?.onDelta?.({ index: base + i, delta: text.slice(sent) });
            sentLen.set(i, text.length);
          }
        }
      }
    };

    const result = streamText({
      model: this.model,
      instructions: screenwriterInstructions(this.scene),
      prompt: beatPrompt(this.transcript, target, this.historyWindow),
      output: Output.object({ schema: beatSchema(this.scene.characters) }),
      temperature: this.temperature,
      providerOptions: effortOptions(this.effort),
      maxRetries: this.maxRetries,
      // streamText 把错误放进流里而不是抛出，不给 onError 会变成
      // unhandled rejection。真正的抛出点是下面 await result.output。
      onError: () => {},
    });

    // 流式阶段：只封到 length-1，最后一个元素还在写。
    let cursor = 0;
    let stopped = false;

    try {
      for await (const partial of result.partialOutputStream) {
        if (typeof partial?.plan === 'string') plan = partial.plan;

        const arr = Array.isArray(partial?.lines)
          ? (partial.lines as PartialLine[])
          : [];

        emitProgress(arr, cursor);

        while (cursor < arr.length - 1) {
          if (!seal(arr[cursor])) {
            stopped = true;
            break;
          }
          cursor++;
        }
        if (stopped) break;
      }
    } catch {
      // 传输层挂了。已经封住的照常返回；一句都没有的话下面会抛。
    }

    if (!stopped) {
      // 收尾：拿校验过的完整结果，把流式阶段没封的（主要是最后一个）补上。
      let authoritative: unknown[] | null = null;

      try {
        const output = await result.output;
        if (typeof output.plan === 'string') plan = output.plan;
        authoritative = output.lines;
      } catch (e) {
        // 整体校验没过。注意 beatSchema 是一荣俱荣的：数组里任何一个元素不合格
        // （最常见是 speakerId 填了个不在名单里的值），整个 parse 都会抛，哪怕
        // 前面九个都好。所以这里不能直接放弃，要自己从原文里把元素捞出来逐个筛。
        if (sealed.length === 0) throw e;
        const rescued = salvage(e);
        // plan 也可能在这次一起丢了：模型不保证按 schema 的键顺序写，
        // 真把 lines 写在 plan 前面时，流式阶段就没机会拿到 plan。
        plan ??= rescued.plan;
        authoritative = rescued.lines;
      }

      for (let i = cursor; i < (authoritative?.length ?? 0); i++) {
        if (!seal(authoritative![i])) break;
      }
    }

    // 立了占位却没等到台词的，逐个撤掉。不撤的话调用方（界面）会留着一条
    // 永远转圈的半截台词。sealed 的 index 是连续的，所以超出这个范围的占位
    // 就是没封住的。
    for (const i of started) {
      if (i >= sealed.length) hooks?.onLineDrop?.({ index: base + i });
    }

    if (sealed.length === 0) {
      throw new RetryableError('这次一句都没生成出来');
    }

    return { lines: sealed, plan };
  }

  private toDialogueLine(out: BeatLineOutput, index: number): DialogueLine {
    const speaker = this.scene.characters.find((c) => c.id === out.speakerId);
    if (!speaker) throw new Error(`场上没有 id 为 ${out.speakerId} 的角色`);

    return {
      index,
      speakerId: speaker.id,
      speakerName: speaker.name,
      text: out.text,
      thought: out.thought,
      emotion: out.emotion,
      action: out.action,
      addressedTo: out.addressedTo,
      wantsToEnd: out.wantsToEnd,
      // intent 不进 DialogueLine：它是调度信息，属于 meta。这样 DialogueLine
      // 在两条路上保持同一个形状。
    };
  }

  /**
   * 连着生成到够 n 句。
   *
   * 一次调用产出一整段，所以这里的循环次数是 ceil(n / 每段句数)，
   * 而不是多 agent 那条路的 n 次。某一段彻底失败时不抛异常：已经生成的照常返回，
   * 通过 onError 报出去。
   */
  async run(
    n: number,
    hooks?: BeatHooks & {
      /** 一整段完成。 */
      onBeat?: (lines: DialogueLine[], meta: BeatMeta) => void;
      /** 某一段彻底失败。不传的话会照常抛出。 */
      onError?: (error: Error, atIndex: number) => void;
      /** 每段之前问一次要不要停。 */
      shouldStop?: () => boolean;
    },
  ): Promise<DialogueLine[]> {
    const produced: DialogueLine[] = [];

    while (produced.length < n) {
      if (hooks?.shouldStop?.()) break;

      const want = clamp(n - produced.length);

      let beat: { lines: DialogueLine[]; meta: BeatMeta };
      try {
        beat = await this.nextBeat(want, {
          onLineStart: hooks?.onLineStart,
          onDelta: hooks?.onDelta,
          onLine: hooks?.onLine,
          onLineDrop: hooks?.onLineDrop,
        });
      } catch (e) {
        hooks?.onError?.(e as Error, this.transcript.length);
        if (!hooks?.onError) throw e;
        break;
      }

      produced.push(...beat.lines);
      hooks?.onBeat?.(beat.lines, beat.meta);

      // 一句都没产出说明再来一次也没意义，别空转。
      if (beat.lines.length === 0) break;
      if (beat.lines.at(-1)?.wantsToEnd) break;
    }

    return produced;
  }

  /** 导出状态。和 Conversation 通用，可以互相接。 */
  dump(): ConversationState {
    return {
      scene: this.scene,
      transcript: [...this.transcript],
      lastSpeakerId: this.transcript.at(-1)?.speakerId ?? null,
    };
  }

  static restore(
    state: ConversationState,
    options?: Omit<ScreenplayOptions, 'scene'>,
  ): Screenplay {
    const s = new Screenplay({ ...options, scene: state.scene });
    s.transcript = [...state.transcript];
    return s;
  }
}

function clamp(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_BEAT_TARGET;
  return Math.max(1, Math.min(MAX_BEAT_LINES, Math.floor(n)));
}

/**
 * 整体校验没过时，从错误原文里把还能用的东西捞出来。
 *
 * NoObjectGeneratedError 带着原始 text，这里重新解析一遍。两种情况：
 *   - text 是合法 JSON，只是校验不过 → 结构问题（最常见是 speakerId 填了个
 *     不在名单里的值）。元素本身是完整的，逐个交给 seal 去筛就行。
 *   - text 不是合法 JSON → 被截断了。流式阶段靠增量解析封住的就是全部，
 *     这里没有更多能给的。
 */
function salvage(error: unknown): { plan: string | null; lines: unknown[] | null } {
  const empty = { plan: null, lines: null };

  const text = (error as { text?: unknown }).text;
  if (typeof text !== 'string') return empty;

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return empty; // 截断了
  }

  const obj = parsed as { plan?: unknown; lines?: unknown } | null;
  return {
    plan: typeof obj?.plan === 'string' ? obj.plan : null,
    lines: Array.isArray(obj?.lines) ? obj.lines : null,
  };
}

/**
 * 把字面量字符串 "null" 归一成真正的 null。
 *
 * 实测这个端点会在 action 上写 "null" 这个字符串（schema 说可以为 null，
 * 模型照着填了个字面量）。不处理的话界面上会渲染出「（冷硬，null）」。
 * 只动这几个可空的描述字段，text 不碰——台词里真写了 null 也是台词。
 */
function normalizeNulls(out: BeatLineOutput): BeatLineOutput {
  const clean = (v: string | null): string | null => {
    if (v === null) return null;
    const t = v.trim();
    return t === '' || t === 'null' || t === 'undefined' || t === '无' ? null : v;
  };

  return {
    ...out,
    thought: clean(out.thought),
    emotion: clean(out.emotion),
    action: clean(out.action),
  };
}
