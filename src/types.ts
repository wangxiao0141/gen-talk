import type { Effort, ModelId } from './model';

// UI 层从 '@/src/types' 一次性拿全部类型，这里把模型相关的两个转出去。
export type { Effort, ModelId };

/** 一个角色的完整定义。goal 和 secrets 是私密的，不会出现在其他角色的上下文里。 */
export interface Character {
  id: string;
  name: string;
  /** 人设。默认对其他角色公开（想隐藏就用 publicProfile 覆盖）。 */
  persona: string;
  /** 这个角色在本场戏里要达成什么。私密。 */
  goal: string;
  /** 说话风格：口头禅、语速、用词习惯。 */
  voice?: string;
  /** 只有这个角色知道的信息。私密。 */
  secrets?: string[];
  /** 其他角色眼中的他。不填则等同 persona。 */
  publicProfile?: string;
}

/** 前置剧情 + 在场角色。 */
export interface Scene {
  title?: string;
  /** 前置剧情：这场对话之前发生了什么。 */
  premise: string;
  /** 物理场景：时间、地点、氛围。 */
  setting?: string;
  /** 这场讨论要围绕的议题。 */
  topic?: string;
  characters: Character[];
}

/** 生成出来的一句台词。 */
export interface DialogueLine {
  /** 从 0 开始的序号。 */
  index: number;
  speakerId: string;
  speakerName: string;
  /** 说出口的话。 */
  text: string;
  /** 没说出口的心理活动。只有本人后续能看到。 */
  thought: string | null;
  /** 当下情绪。 */
  emotion: string | null;
  /** 伴随的动作或神态。 */
  action: string | null;
  /** 主要对谁说，空数组表示对所有人。 */
  addressedTo: string[];
  /** 这个角色认为这场戏可以收了。 */
  wantsToEnd: boolean;
}

/** 谁下一个说话。 */
export type TurnPolicy =
  /** 按 characters 顺序轮流。零额外开销。 */
  | 'round-robin'
  /** 一次导演调用挑人，并给出发言意图。默认。 */
  | 'director'
  /** 每个角色各报一个发言欲望分，最高的说。N 次并行调用。 */
  | 'bidding';

export interface ConversationOptions {
  scene: Scene;
  /** 台词生成用的模型，默认 claude-sonnet-5。 */
  model?: ModelId;
  /** 导演调度用的模型，默认 claude-haiku-4-5（够用且快）。 */
  directorModel?: ModelId;
  /** 台词生成的思考强度，默认 none。 */
  effort?: Effort;
  /** 导演调度的思考强度，默认 none。 */
  directorEffort?: Effort;
  policy?: TurnPolicy;
  /** 传输层重试次数，默认 4（端点偶发 empty response）。 */
  maxRetries?: number;
  /**
   * 解析失败/跳出角色的重试次数（含第一次），默认 3。
   * SDK 的 maxRetries 不覆盖这两种情况，见 retry.ts。
   */
  parseAttempts?: number;
  /** 每次因解析失败或跳出角色而重试时回调，用来观测真实失败率。 */
  onRetry?: (error: Error, attempt: number) => void;
  /** 台词生成温度，默认 0.9。 */
  temperature?: number;
  /** 喂给角色的历史条数，默认全部。 */
  historyWindow?: number;
}

/** 可序列化的对话状态，用来跨进程续写。 */
export interface ConversationState {
  scene: Scene;
  transcript: DialogueLine[];
  lastSpeakerId: string | null;
}
