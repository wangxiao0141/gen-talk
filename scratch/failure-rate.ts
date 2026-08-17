import { NoObjectGeneratedError, Output, generateText } from 'ai';
import { coerceToJson, extractJsonObject } from '../src/extract-json';
import { resolveModel, type ModelId } from '../src/model';
import { characterInstructions, turnPrompt } from '../src/prompt';
import { lineSchema } from '../src/schema';
import { silenceExpectedWarnings } from '../src/warnings';
import { scene } from '../examples/scene';
import { transcript } from './fixture';

silenceExpectedWarnings();

/**
 * 量化 coerceToJson 接进链路后的效果，并把剩余失败按真实原因分类。
 *
 * 注意 e.text 是中间件处理前的原文（上一轮诊断已确认），所以这里要自己
 * 跑一遍 coerceToJson 才能判断"救不回来"是不是真的。
 */

/** 拒演：模型跳出角色说自己是 AI。不能用"不能"这类词判断——台词里就有。 */
const REFUSAL = /我作为一个?\s*AI|作为 ?AI 助手|我是一个 ?AI|无法扮演|不能扮演|跳出角色|我的设计初衷/;

type Cause = 'truncated' | 'refusal' | 'prose-no-json' | 'other';

function classify(raw: string): { cause: Cause; detail: string } {
  if (REFUSAL.test(raw)) {
    return { cause: 'refusal', detail: raw.slice(0, 46).replace(/\n/g, ' ') };
  }
  if (!raw.includes('{')) {
    return { cause: 'prose-no-json', detail: raw.slice(0, 46).replace(/\n/g, ' ') };
  }
  if (extractJsonObject(raw) === null) {
    // 有 { 但括号配不平 = 被截断
    return { cause: 'truncated', detail: `尾部: ${JSON.stringify(raw.slice(-34))}` };
  }
  return { cause: 'other', detail: `首40: ${JSON.stringify(raw.slice(0, 40))}` };
}

const zhou = scene.characters.find((c) => c.id === 'zhou')!;
const instructions = characterInstructions(scene, zhou);
const prompt = turnPrompt(transcript, zhou, '给出数据，但不要主动摊牌最坏估算', undefined);

const N = 10;

for (const id of ['claude-haiku-4-5', 'claude-sonnet-5'] as ModelId[]) {
  let ok = 0;
  let rescuable = 0;
  const causes = new Map<Cause, string[]>();

  for (let i = 0; i < N; i++) {
    try {
      await generateText({
        model: resolveModel(id),
        instructions,
        prompt,
        output: Output.object({ schema: lineSchema }),
        temperature: 0.9,
        maxRetries: 0,
      });
      ok++;
    } catch (e) {
      if (!NoObjectGeneratedError.isInstance(e)) {
        const list = causes.get('other') ?? [];
        list.push(`非解析错误: ${(e as Error).message.split('\n')[0]!.slice(0, 60)}`);
        causes.set('other', list);
        continue;
      }

      const raw = e.text ?? '';
      // coerceToJson 能救的话说明中间件没接上，是 bug 而不是模型问题
      try {
        JSON.parse(coerceToJson(raw));
        rescuable++;
      } catch {
        /* 确实救不回来 */
      }

      const { cause, detail } = classify(raw);
      const list = causes.get(cause) ?? [];
      list.push(detail);
      causes.set(cause, list);
    }
  }

  console.log(`\n${'='.repeat(72)}\n${id}: 成功 ${ok}/${N}`);
  if (rescuable) {
    console.log(`  ⚠ 其中 ${rescuable} 次 coerceToJson 本可救回 → 中间件没生效，是 bug`);
  }
  for (const [cause, list] of causes) {
    console.log(`  ${cause} ×${list.length}`);
    for (const d of list) console.log(`      ${d}`);
  }
}
