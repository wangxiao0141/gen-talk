/**
 * 模型清单和默认值。这个文件必须保持零 import、零副作用。
 *
 * 为什么单独拆出来：model.ts 的模块体会构造 provider 并读
 * process.env.AI_API_KEY。浏览器侧的代码（面板要列出可选模型）只要从 model.ts
 * 做一次值导入，整条 AI SDK 链就会被打进客户端 chunk。类型导入会被擦除、没这个
 * 问题，值导入不会。所以数据放这里，model.ts 再 re-export，保持单一来源。
 */

/** 端点上可用的模型。用 /v1/models 拉到的。 */
export const MODELS = [
  'claude-opus-5',
  'claude-opus-4-8',
  'claude-opus-4-7',
  'claude-opus-4-6',
  'claude-opus-4-5',
  'claude-sonnet-5',
  'claude-sonnet-4-6',
  'claude-sonnet-4-5',
  'claude-haiku-4-5',
  'gpt-5.6-luna',
  'gpt-5.6-sol',
  'gpt-5.6-terra',
  'gpt-5.5',
  'gpt-5.4',
] as const;

export type ModelId = (typeof MODELS)[number];

/**
 * 思考强度。none = 请求体里不带 reasoning_effort。
 *
 * 注意 none 不等于"不思考"：gpt-* 系列不带这个参数时会自己决定要不要推理，
 * luna 尤其激进。要压住推理得显式给 'low'，见 DEFAULT_EFFORT。
 */
export type Effort = 'none' | 'low' | 'medium' | 'high';

/**
 * 实测单次调用耗时（2026-08-16，同一个提示词各跑两次）。
 * 面板上要显示，所以放在这个零依赖的文件里。
 */
export const MODEL_SPEED: Partial<Record<ModelId, string>> = {
  'gpt-5.6-luna': '~3.4s（低强度）／9~18s（不带参数）',
  'gpt-5.6-terra': '~2s',
  'gpt-5.5': '~2s',
  'gpt-5.6-sol': '~2.2s',
  'claude-haiku-4-5': '~2s',
  'claude-opus-5': '~2.4s',
  'claude-sonnet-5': '~3.2s',
};

/**
 * 不带 reasoning_effort 时会自己放开推理、明显变慢的模型。
 * 面板上如果这些模型配了 effort='none' 就该给个提示。
 */
export const REASONS_BY_DEFAULT: readonly ModelId[] = [
  'gpt-5.6-luna',
  'gpt-5.6-sol',
  'gpt-5.6-terra',
];

export function isGpt(id: ModelId): boolean {
  return id.startsWith('gpt-');
}

export const DEFAULT_MODEL: ModelId = 'gpt-5.6-luna';
/**
 * 导演也用 luna，跟台词模型保持一致。
 *
 * 代价：导演是每句话前的串行阻塞调用，luna 低强度约 3.4s，haiku 约 2s，
 * 所以 director 策略下每句大约多 1.4s。嫌慢就在面板上把导演换成
 * claude-haiku-4-5——它只做"下一句谁说"的判断，不产出台词。
 */
export const DEFAULT_DIRECTOR_MODEL: ModelId = 'gpt-5.6-luna';

/**
 * 默认最低强度。
 *
 * 对 luna 这是必需的而不是可选的：实测不带参数时 9.5s / 18.1s（推理 144 / 831
 * token），给了 'low' 之后 3.3s / 3.6s、推理 0。claude-* 那边代理不报
 * reasoning_tokens，给 'low' 无害，给 'high' 会让输出暴涨（实测 242 → 1931
 * token）纯拖慢。所以 'low' 是两个系列的共同最优默认。
 */
export const DEFAULT_EFFORT: Effort = 'low';
