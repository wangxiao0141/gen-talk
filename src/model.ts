import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { wrapLanguageModel, type LanguageModel } from 'ai';
import { jsonModeMiddleware } from './json-mode';
import { isGpt, type Effort, type ModelId } from './model-ids';

export {
  DEFAULT_DIRECTOR_MODEL,
  DEFAULT_EFFORT,
  DEFAULT_MODEL,
  MODELS,
  MODEL_SPEED,
  REASONS_BY_DEFAULT,
  isGpt,
  type Effort,
  type ModelId,
} from './model-ids';

/**
 * 端点没有默认值，必须自己配。缺了就报错——但是在 resolveModel 里报，不是在模块
 * 顶层报，否则 next build 阶段光是 import 到这个文件就会挂。
 */
function endpoint() {
  const baseURL = process.env.AI_BASE_URL;
  if (!baseURL) {
    throw new Error(
      'AI_BASE_URL 没设置。复制 .env.example 成 .env，填上 OpenAI 兼容端点地址和 AI_API_KEY。',
    );
  }
  return { baseURL, apiKey: process.env.AI_API_KEY ?? '' };
}

/**
 * supportsStructuredOutputs 分家：gpt-* 在这个端点上真的执行
 * response_format.json_schema，claude-* 不执行（实测发 json_schema 反而会让它
 * 返回散文）。所以只给 gpt 开原生约束，claude 走 json_object + schema 进提示词。
 *
 * 两个 provider 都是首次用到时才建，建完缓存。
 */
let nativeProvider: ReturnType<typeof createOpenAICompatible> | undefined;
let promptProvider: ReturnType<typeof createOpenAICompatible> | undefined;

function providerFor(id: ModelId) {
  if (isGpt(id)) {
    nativeProvider ??= createOpenAICompatible({
      name: 'zfw',
      ...endpoint(),
      supportsStructuredOutputs: true,
    });
    return nativeProvider;
  }
  promptProvider ??= createOpenAICompatible({ name: 'zfw', ...endpoint() });
  return promptProvider;
}

/**
 * 拿一个可用的模型实例。
 *
 * jsonModeMiddleware 一并解决三件事：schema 进提示词、非流式抠 JSON、
 * 流式增量抠 JSON。不用 SDK 自带的 extractJsonMiddleware()——它在自定义
 * transform 下会切到 buffering，把流式吃掉。详见 json-mode.ts。
 */
export function resolveModel(id: ModelId): LanguageModel {
  const base = providerFor(id)(id);
  return wrapLanguageModel({ model: base, middleware: [jsonModeMiddleware] });
}

/**
 * 思考强度转 providerOptions。effort 为 none/undefined 时返回 undefined，
 * 请求体里就不会出现 reasoning_effort。
 *
 * key 用 'zfw'：openai-compatible 取 provider 名的第一段
 * （`'zfw.chat'.split('.')[0]`）作为 providerOptions 的命名空间。
 */
export function effortOptions(effort: Effort | undefined) {
  if (!effort || effort === 'none') return undefined;
  return { zfw: { reasoningEffort: effort } };
}
