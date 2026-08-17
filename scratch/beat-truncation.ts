import { Output, streamText } from 'ai';
import { effortOptions, resolveModel } from '../src/model';
import type { ModelId } from '../src/model';
import { beatSchema } from '../src/schema';
import { beatPrompt, screenwriterInstructions } from '../src/screenplay-prompt';
import { silenceExpectedWarnings } from '../src/warnings';
import { scene } from '../examples/scene';

silenceExpectedWarnings();

/**
 * 一次调用要 N 句，实际给几句、为什么停。
 *
 *   pnpm tsx scratch/beat-truncation.ts 8 gpt-5.6-luna
 *
 * 起因：examples/screenplay-demo.ts 要 6 句只拿到 3 句，第 4 句流到一半没了。
 * 要区分是"模型自己觉得该收了"（finishReason=stop）还是"被截断"（length）。
 */
const target = Number(process.argv[2] ?? 8);
const model = (process.argv[3] as ModelId) ?? 'gpt-5.6-luna';
const maxOutputTokens = process.argv[4] ? Number(process.argv[4]) : undefined;

const result = streamText({
  model: resolveModel(model),
  instructions: screenwriterInstructions(scene),
  prompt: beatPrompt([], target),
  output: Output.object({ schema: beatSchema(scene.characters) }),
  temperature: 0.9,
  providerOptions: effortOptions('low'),
  maxRetries: 2,
  maxOutputTokens,
  onError: (e) => console.error('[stream error]', e),
});

let raw = '';
for await (const delta of result.textStream) raw += delta;

const finishReason = await result.finishReason;
const usage = await result.usage;

console.log(`\n模型 ${model} / 要 ${target} 句 / maxOutputTokens=${maxOutputTokens ?? '未设'}`);
console.log(`finishReason: ${finishReason}`);
console.log(`usage:`, usage);
console.log(`原始文本 ${raw.length} 字符`);

// 键的实际顺序：schema 里 plan 在 lines 前面，但模型不一定照办。
const keys = [...raw.matchAll(/"(plan|lines)"\s*:/g)].map((m) => m[1]);
console.log(`键出现顺序: ${keys.join(' → ') || '（没找到）'}`);

let parsed: unknown = null;
try {
  parsed = JSON.parse(raw);
  console.log('JSON 可解析：是');
} catch (e) {
  console.log(`JSON 可解析：否（${(e as Error).message.slice(0, 60)}）`);
}

const lines = (parsed as { lines?: unknown[] } | null)?.lines;
if (Array.isArray(lines)) console.log(`完整元素 ${lines.length} 个`);
else console.log(`元素数（数括号）: ${(raw.match(/"speakerId"/g) ?? []).length}`);

console.log(`\n尾部 200 字符：\n${raw.slice(-200)}`);
