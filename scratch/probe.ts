import { generateText, Output } from 'ai';
import { z } from 'zod';
import { effortOptions, resolveModel, type Effort, type ModelId } from '../src/model';

/** 验证 resolveModel 出来的模型能不能稳定产出符合 schema 的对象。 */
const schema = z.object({
  text: z.string(),
  thought: z.string().nullable(),
  emotion: z.string().nullable(),
  wantsToEnd: z.boolean(),
});

const REPEATS = 3;

async function run(id: ModelId, effort: Effort) {
  let ok = 0;
  const errs: string[] = [];
  let sample = '';

  for (let i = 0; i < REPEATS; i++) {
    try {
      const { output } = await generateText({
        model: resolveModel(id),
        instructions: '你扮演林悦，产品负责人，说话强势。只说一句台词。',
        prompt: '陈默说这个漏单风险他不签字。说下一句。',
        output: Output.object({ schema }),
        temperature: 0.9,
        providerOptions: effortOptions(effort),
      });
      // zod 已校验：字段齐全、类型正确
      if (typeof output.text === 'string' && typeof output.wantsToEnd === 'boolean') {
        ok++;
        if (!sample) sample = output.text;
      }
    } catch (e) {
      errs.push((e as Error).message.split('\n')[0]!.slice(0, 90));
    }
  }

  const label = `${id} / effort=${effort}`;
  console.log(`${label.padEnd(34)} ${ok}/${REPEATS}${errs.length ? `  err: ${errs[0]}` : ''}`);
  if (sample) console.log(`${' '.repeat(36)}「${sample.slice(0, 44)}」`);
}

const combos: Array<[ModelId, Effort]> = [
  ['claude-sonnet-5', 'none'],
  ['claude-sonnet-5', 'high'],
  ['claude-haiku-4-5', 'none'],
  ['claude-opus-5', 'none'],
  ['gpt-5.6-sol', 'none'],
  ['gpt-5.6-sol', 'high'],
];

for (const [id, effort] of combos) await run(id, effort);
