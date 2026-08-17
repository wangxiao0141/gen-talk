import { generateText, Output, streamText, type LanguageModel } from 'ai';
import {
  DEFAULT_DIRECTOR_MODEL,
  DEFAULT_EFFORT,
  DEFAULT_MODEL,
  effortOptions,
  resolveModel,
  type Effort,
  type ModelId,
} from './model';
import { RefusalError, looksLikeRefusal, withParseRetry } from './retry';
import { bidSchema, directorSchema, lineSchema } from './schema';
import {
  bidInstructions,
  bidPrompt,
  characterInstructions,
  directorInstructions,
  directorPrompt,
  turnPrompt,
} from './prompt';
import type {
  Character,
  ConversationOptions,
  ConversationState,
  DialogueLine,
  Scene,
  TurnPolicy,
} from './types';

/** 单句生成的调试信息，nextLine 会一起返回。 */
export interface TurnMeta {
  policy: TurnPolicy;
  /** 导演给的调度理由，或竞价的分数明细。 */
  reason: string | null;
  /** 这句话被要求达成的目的。 */
  intent: string | null;
  /** 实际生成这句话的模型。 */
  model: ModelId;
}

export class Conversation {
  readonly scene: Scene;
  private transcript: DialogueLine[] = [];
  private lastSpeakerId: string | null = null;

  private readonly modelId: ModelId;
  private readonly directorModelId: ModelId;
  private readonly model: LanguageModel;
  private readonly directorModel: LanguageModel;
  private readonly effort: Effort;
  private readonly directorEffort: Effort;
  private readonly policy: TurnPolicy;
  private readonly temperature: number;
  private readonly historyWindow: number | undefined;
  private readonly maxRetries: number;
  private readonly parseAttempts: number;
  private readonly onRetry: ((error: Error, attempt: number) => void) | undefined;

  constructor(options: ConversationOptions) {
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
    this.directorModelId = options.directorModel ?? DEFAULT_DIRECTOR_MODEL;
    // 模型实例在构造时解析一次，避免每句话都重新包一层中间件。
    this.model = resolveModel(this.modelId);
    this.directorModel = resolveModel(this.directorModelId);
    // 默认 'low' 而不是 undefined：不带 reasoning_effort 时 gpt-* 会自己放开
    // 推理，luna 实测能跑到 18 秒。详见 model-ids.ts 的 DEFAULT_EFFORT。
    this.effort = options.effort ?? DEFAULT_EFFORT;
    this.directorEffort = options.directorEffort ?? DEFAULT_EFFORT;
    this.policy = options.policy ?? 'director';
    this.temperature = options.temperature ?? 0.9;
    this.historyWindow = options.historyWindow;
    // 该端点偶发 empty response（实测约 1/16，重试即恢复），SDK 默认 2 次不够。
    this.maxRetries = options.maxRetries ?? 4;
    // 解析失败/跳出角色的重试次数。实测单次成功率 haiku 8/10、sonnet 9/10，
    // 3 次尝试能把单句失败率压到千分之几。
    this.parseAttempts = options.parseAttempts ?? 3;
    this.onRetry = options.onRetry;
  }

  get lines(): readonly DialogueLine[] {
    return this.transcript;
  }

  /** 上一句里有人想收场。调用方可以据此停下。 */
  get shouldEnd(): boolean {
    return this.transcript.at(-1)?.wantsToEnd ?? false;
  }

  /**
   * 生成下一句。这是核心 API：一次调用推进一句。
   *
   * 内部一律走 streamText——单一代码路径，不用维护流式和非流式两套。
   * 不传 hooks.onDelta 时行为和以前完全一样，只是多消费一次流。
   */
  async nextLine(
    options?: {
      /** 指定谁说话，跳过调度。 */
      override?: { speakerId: string; intent?: string };
      /**
       * 每次尝试开始时回调一次——注意是每次「尝试」，不是每句。
       *
       * 解析失败或拒演会重试，重试时 onDelta 从头再来一遍。所以这个回调
       * 兼作「重置信号」：收到它就该把这一句已经拼出来的文本清空，否则
       * 重试的增量会接在上一次的残句后面，同一句被拼两遍。
       */
      onSpeaker?: (speaker: Character, meta: TurnMeta) => void;
      /** text 字段每长出一截就回调一次，传增量。 */
      onDelta?: (delta: string) => void;
    },
  ): Promise<{ line: DialogueLine; meta: TurnMeta }> {
    const override = options?.override;
    const picked = override
      ? {
          speaker: this.characterById(override.speakerId),
          intent: override.intent ?? null,
          reason: '调用方指定',
        }
      : await this.pickSpeaker();

    const meta: TurnMeta = {
      policy: this.policy,
      reason: picked.reason,
      intent: picked.intent,
      model: this.modelId,
    };

    const instructions = characterInstructions(this.scene, picked.speaker);
    const prompt = turnPrompt(
      this.transcript,
      picked.speaker,
      picked.intent,
      this.historyWindow,
    );

    // 解析失败和跳出角色都要自己重试：SDK 的 maxRetries 只管传输层。
    const output = await withParseRetry(
      async () => {
        // 放在重试闭包内：每次尝试都重新发一次，客户端据此清掉上次的残句。
        options?.onSpeaker?.(picked.speaker, meta);

        const result = streamText({
          model: this.model,
          instructions,
          prompt,
          output: Output.object({ schema: lineSchema }),
          temperature: this.temperature,
          providerOptions: effortOptions(this.effort),
          maxRetries: this.maxRetries,
          // streamText 把错误放进流里而不是抛出，不给 onError 会变成
          // unhandled rejection。真正的抛出点是下面 await result.output。
          onError: () => {},
        });

        // 必须消费流，否则 result.output 不会 settle。顺带把 text 的增量推出去。
        let sent = 0;
        for await (const partial of result.partialOutputStream) {
          const text = partial?.text;
          if (typeof text !== 'string' || text.length <= sent) continue;
          options?.onDelta?.(text.slice(sent));
          sent = text.length;
        }

        const output = await result.output;
        // schema 校验管不了内容：模型可能规规矩矩填了 JSON，但 text 里写的是
        // "我是 AI 不能扮演"。这种要当失败重试，否则会作为台词进 transcript。
        if (looksLikeRefusal(output.text)) throw new RefusalError(output.text);
        return output;
      },
      this.parseAttempts,
      this.onRetry,
    );

    const line: DialogueLine = {
      index: this.transcript.length,
      speakerId: picked.speaker.id,
      speakerName: picked.speaker.name,
      ...output,
    };

    this.transcript.push(line);
    this.lastSpeakerId = line.speakerId;

    return { line, meta };
  }

  /**
   * 连续生成 n 句。有人想收场就提前停。
   *
   * 某一句彻底失败（重试也没救回来）时不抛异常：已经生成的部分照常返回，
   * 通过 onError 报出去。这个端点偶发 empty response，一句失败就把整场
   * 对话丢掉太浪费。
   */
  async run(
    n: number,
    hooks?: {
      /** 一句完成。 */
      onLine?: (line: DialogueLine, meta: TurnMeta) => void;
      /** 调度出了说话人，台词还没开始。UI 可以先立占位。 */
      onSpeaker?: (speaker: Character, meta: TurnMeta) => void;
      /** 台词逐字长出来。 */
      onDelta?: (delta: string) => void;
      /** 某句彻底失败。不传的话会照常抛出。 */
      onError?: (error: Error, atIndex: number) => void;
      /** 每次循环前问一次要不要停，用来支持中断。 */
      shouldStop?: () => boolean;
    },
  ): Promise<DialogueLine[]> {
    const produced: DialogueLine[] = [];
    for (let i = 0; i < n; i++) {
      if (hooks?.shouldStop?.()) break;

      let result: { line: DialogueLine; meta: TurnMeta };
      try {
        result = await this.nextLine({
          onSpeaker: hooks?.onSpeaker,
          onDelta: hooks?.onDelta,
        });
      } catch (e) {
        hooks?.onError?.(e as Error, this.transcript.length);
        if (!hooks?.onError) throw e;
        break;
      }
      produced.push(result.line);
      hooks?.onLine?.(result.line, result.meta);
      if (result.line.wantsToEnd) break;
    }
    return produced;
  }

  /** 导出状态，存库或跨进程续写。 */
  dump(): ConversationState {
    return {
      scene: this.scene,
      transcript: [...this.transcript],
      lastSpeakerId: this.lastSpeakerId,
    };
  }

  /** 从 dump 的状态恢复。 */
  static restore(
    state: ConversationState,
    options?: Omit<ConversationOptions, 'scene'>,
  ): Conversation {
    const c = new Conversation({ ...options, scene: state.scene });
    c.transcript = [...state.transcript];
    c.lastSpeakerId = state.lastSpeakerId;
    return c;
  }

  private characterById(id: string): Character {
    const c = this.scene.characters.find((x) => x.id === id);
    if (!c) throw new Error(`场上没有 id 为 ${id} 的角色`);
    return c;
  }

  private async pickSpeaker(): Promise<{
    speaker: Character;
    intent: string | null;
    reason: string | null;
  }> {
    // 第一句没有上下文可以调度，直接让第一个角色开场。
    if (this.transcript.length === 0) {
      return {
        speaker: this.scene.characters[0]!,
        intent: '开场。把话题引出来。',
        reason: '开场第一句',
      };
    }

    switch (this.policy) {
      case 'round-robin':
        return { speaker: this.nextInOrder(), intent: null, reason: null };
      case 'bidding':
        return this.pickByBidding();
      case 'director':
        return this.pickByDirector();
    }
  }

  private nextInOrder(): Character {
    const list = this.scene.characters;
    const i = list.findIndex((c) => c.id === this.lastSpeakerId);
    return list[(i + 1) % list.length]!;
  }

  private async pickByDirector() {
    // 导演这一步不检查跳出角色（它本来就不演角色），但解析失败同样要重试。
    const output = await withParseRetry(
      async () => {
        const { output } = await generateText({
          model: this.directorModel,
          instructions: directorInstructions(this.scene),
          prompt: directorPrompt(
            this.transcript,
            this.lastSpeakerId,
            this.historyWindow,
          ),
          output: Output.object({
            schema: directorSchema(this.scene.characters),
          }),
          temperature: 0.3,
          providerOptions: effortOptions(this.directorEffort),
          maxRetries: this.maxRetries,
        });
        return output;
      },
      this.parseAttempts,
      this.onRetry,
    );

    return {
      speaker: this.characterById(output.speakerId),
      intent: output.intent,
      reason: output.reason,
    };
  }

  private async pickByBidding() {
    // 上一句刚说完的人不参与竞价，避免自己接自己。
    const bidders = this.scene.characters.filter(
      (c) => c.id !== this.lastSpeakerId,
    );

    const bids = await Promise.all(
      bidders.map(async (c) => {
        try {
          const output = await withParseRetry(
            async () => {
              const { output } = await generateText({
                model: this.model,
                instructions: bidInstructions(this.scene, c),
                prompt: bidPrompt(this.transcript, c, this.historyWindow),
                output: Output.object({ schema: bidSchema }),
                temperature: 0.4,
                // 必须传：不带 reasoning_effort 时 gpt-* 会自己放开推理，而竞价
                // 是每句 N-1 次调用，一句就能拖到十几秒。
                providerOptions: effortOptions(this.effort),
                maxRetries: this.maxRetries,
              });
              return output;
            },
            this.parseAttempts,
            this.onRetry,
          );
          return { character: c, ...output };
        } catch {
          // 单个角色报价失败不该让整句话失败：给个最低分让他这轮别说话。
          return { character: c, urgency: -1, intent: '' };
        }
      }),
    );

    bids.sort((a, b) => b.urgency - a.urgency);
    const winner = bids[0]!;
    // 全员报价失败：退回轮流，总比抛异常好。
    if (winner.urgency < 0) {
      return { speaker: this.nextInOrder(), intent: null, reason: '竞价全部失败，退回轮流' };
    }

    return {
      speaker: winner.character,
      intent: winner.intent,
      reason: bids
        .map((b) => `${b.character.name} ${b.urgency.toFixed(1)}`)
        .join(' / '),
    };
  }
}
