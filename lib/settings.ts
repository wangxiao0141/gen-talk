// 从 model-ids 拿，不从 model：后者的模块体会构造 provider、读 env，
// 一个值导入就会把整条 AI SDK 链拖进浏览器 chunk。
import {
  DEFAULT_DIRECTOR_MODEL,
  DEFAULT_EFFORT,
  DEFAULT_MODEL,
  MODEL_SPEED,
  REASONS_BY_DEFAULT,
} from '@/src/model-ids';
// 同理，不从 @/src/screenplay 拿这两个常量。
import { DEFAULT_BEAT_TARGET } from '@/src/limits';
import type { Effort, ModelId, TurnPolicy } from '@/src/types';
import type { RunSettings } from '@/lib/use-talk';
import type { CodexReasoningEffort, ModelBackend, TalkMode } from '@/lib/protocol';

/**
 * 面板上的参数。字段全部必填，Select 就不用处理 undefined
 * （Radix Select 也不接受空字符串当 value）。
 */
export interface Settings {
  /** 模型从兼容 API 还是本机 Codex CLI 获取。 */
  backend: ModelBackend;
  /** default 表示使用本机 Codex 目录的首选模型。 */
  codexModel: string;
  /** default 表示使用所选模型的默认强度。 */
  codexEffort: CodexReasoningEffort | 'default';
  /** 走哪条产出路径。见 lib/protocol.ts 的 TalkMode。 */
  mode: TalkMode;
  turns: number;
  policy: TurnPolicy;
  model: ModelId;
  directorModel: ModelId;
  effort: Effort;
  directorEffort: Effort;
  temperature: number;
  /** 喂给角色的历史条数。0 表示全部。 */
  historyWindow: number;
  /** 单 agent 模式下一次调用产出几句。 */
  beatTarget: number;
}

export const DEFAULT_SETTINGS: Settings = {
  backend: 'api',
  codexModel: 'default',
  codexEffort: 'default',
  mode: 'multi',
  turns: 8,
  policy: 'director',
  model: DEFAULT_MODEL,
  directorModel: DEFAULT_DIRECTOR_MODEL,
  // 默认 low 而不是 none：gpt-* 不带 reasoning_effort 时会自己放开推理，
  // luna 实测能跑到 18 秒。详见 src/model-ids.ts 的 DEFAULT_EFFORT。
  effort: DEFAULT_EFFORT,
  directorEffort: DEFAULT_EFFORT,
  temperature: 0.9,
  historyWindow: 0,
  beatTarget: DEFAULT_BEAT_TARGET,
};

/** 面板参数 -> 请求参数。把哨兵值翻译回 undefined。 */
export function toRunSettings(s: Settings): RunSettings {
  return {
    backend: s.backend,
    codexModel: s.codexModel === 'default' ? undefined : s.codexModel,
    codexEffort: s.codexEffort === 'default' ? undefined : s.codexEffort,
    mode: s.backend === 'codex' ? 'single' : s.mode,
    beatTarget: s.beatTarget,
    turns: s.turns,
    policy: s.policy,
    model: s.model,
    directorModel: s.directorModel,
    effort: s.effort === 'none' ? undefined : s.effort,
    directorEffort: s.directorEffort === 'none' ? undefined : s.directorEffort,
    temperature: s.temperature,
    historyWindow: s.historyWindow > 0 ? s.historyWindow : undefined,
  };
}

export const BACKENDS: { value: ModelBackend; label: string; hint: string }[] = [
  {
    value: 'codex',
    label: '本地 Codex',
    hint: '复用当前电脑上的 Codex 登录状态。第一版固定为单 agent，可选择本机 Codex 支持的模型和思考强度。',
  },
  {
    value: 'api',
    label: '兼容 API',
    hint: '使用 AI_BASE_URL 和 AI_API_KEY，可用单 agent 或完整多 agent。',
  },
];

export const MODES: { value: TalkMode; label: string; hint: string }[] = [
  {
    value: 'multi',
    label: '多 agent（一句一次调用）',
    hint: '每个角色一次独立调用，只拿到自己该知道的东西。信息隔离是架构保证的，但每句都要一次（导演模式两次）调用。',
  },
  {
    value: 'single',
    label: '单 agent（一次调用出一段）',
    hint: '一个模型兼任导演和所有演员，一次调用写出连续几句，能做跨句呼应和抢话。快得多、便宜得多，代价是它知道所有人的秘密——信息隔离只能靠提示词约束。',
  },
];

export const POLICIES: { value: TurnPolicy; label: string; hint: string }[] = [
  {
    value: 'director',
    label: '导演调度',
    hint: '每句多一次导演调用，挑人并给发言意图',
  },
  { value: 'bidding', label: '竞价', hint: '每句 N-1 次并行调用，最想说的人说' },
  { value: 'round-robin', label: '轮流', hint: '按角色顺序，零额外开销' },
];

export const EFFORTS: { value: Effort; label: string }[] = [
  // 'none' 的措辞刻意不叫"不开思考"：它的实际含义是"不发 reasoning_effort
  // 参数"，而 gpt-* 在没有这个参数时会自己决定要不要推理，往往更慢。
  { value: 'none', label: '不指定（模型自己定，可能更慢）' },
  { value: 'low', label: '低（最快）' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高（明显更慢）' },
];

/** 模型选择器上要显示的实测耗时。 */
export function modelHint(id: ModelId): string | null {
  return MODEL_SPEED[id] ?? null;
}

/**
 * 这套组合会不会踩到"不指定强度导致模型自由推理"的坑。
 * 踩到就在面板上给个提示，别让人自己撞一遍。
 */
export function effortWarning(model: ModelId, effort: Effort): string | null {
  if (effort !== 'none' || !REASONS_BY_DEFAULT.includes(model)) return null;
  return `${model} 在不指定强度时会自己放开推理，实测能慢好几倍。建议选「低」。`;
}
