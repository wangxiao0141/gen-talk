import { Conversation, MODELS, silenceExpectedWarnings } from '../src/index';
import type { Effort, ModelId, TurnPolicy } from '../src/index';
import { scene } from './scene';

silenceExpectedWarnings();

/**
 * 跑一场对话。台词逐字打印，所以命令行也能验收流式。
 *
 *   pnpm demo                                   12 句，导演调度，默认模型
 *   pnpm demo 20 bidding                        20 句，竞价调度
 *   pnpm demo 8 round-robin                     8 句，轮流
 *   pnpm demo 12 director claude-sonnet-5       换模型
 *   pnpm demo 12 director gpt-5.6-luna none     再指定思考强度（none = 不发参数）
 */
const turns = Number(process.argv[2] ?? 12);
const policy = (process.argv[3] as TurnPolicy) ?? 'director';
const model = process.argv[4] as ModelId | undefined;
const effort = process.argv[5] as Effort | undefined;

if (!process.env.AI_API_KEY) {
  console.error('缺少 AI_API_KEY。把 .env.example 复制成 .env 并填好。');
  process.exit(1);
}
if (model && !MODELS.includes(model)) {
  console.error(`未知模型 ${model}。可用：\n  ${MODELS.join('\n  ')}`);
  process.exit(1);
}

const conversation = new Conversation({
  scene,
  policy,
  model,
  effort,
  // 把重试暴露出来：这个端点解析失败和拒演都会触发，看得见才好调。
  onRetry: (err, attempt) => {
    const first = err.message.split('\n')[0] ?? err.message;
    process.stdout.write(`\n\x1b[33m[重试 ${attempt}] ${first.slice(0, 70)}\x1b[0m\n`);
  },
});

const head = [policy, model ?? '默认模型', effort ? `思考=${effort}` : '思考=low']
  .filter(Boolean)
  .join(' / ');
console.log(`\n《${scene.title}》  ${head} / ${turns} 句\n${'─'.repeat(60)}\n`);

const started = Date.now();
let firstDeltaAt: number | null = null;
/** 这一句的名字打过了没有。onSpeaker 每次「尝试」都会来，重试时不该重复打名字。 */
let headerPrinted = false;

await conversation.run(turns, {
  // 调度一出结果就打名字，台词随后逐字续在同一行——这样等待感落在名字出现之前，
  // 而不是整句话憋完才蹦出来。
  onSpeaker: (speaker, meta) => {
    if (headerPrinted) {
      // 重试：上一次的残句已经打在屏幕上了，换行另起，别接着拼。
      process.stdout.write('\n  \x1b[90m（重试，上面那半句作废）\x1b[0m\n  ');
      return;
    }
    if (meta.reason) process.stdout.write(`\x1b[90m[调度] ${meta.reason}\x1b[0m\n`);
    process.stdout.write(`\x1b[1m${speaker.name}\x1b[0m\n  `);
    headerPrinted = true;
  },
  onDelta: (delta) => {
    firstDeltaAt ??= Date.now();
    process.stdout.write(delta);
  },
  onLine: (line) => {
    headerPrinted = false; // 这一句收尾，下一句要重新打名字
    const bits: string[] = [];
    if (line.emotion) bits.push(line.emotion);
    if (line.action) bits.push(line.action);
    process.stdout.write('\n');
    if (bits.length) process.stdout.write(`  \x1b[90m（${bits.join('，')}）\x1b[0m\n`);
    if (line.thought) process.stdout.write(`  \x1b[90m心里：${line.thought}\x1b[0m\n`);
    process.stdout.write('\n');
  },
  onError: (err, at) => {
    console.error(
      `\x1b[31m第 ${at + 1} 句生成失败，前面的内容保留：${err.message.split('\n')[0]}\x1b[0m\n`,
    );
  },
});

const total = ((Date.now() - started) / 1000).toFixed(1);
const ttft = firstDeltaAt ? ((firstDeltaAt - started) / 1000).toFixed(1) : '-';
console.log(
  `${'─'.repeat(60)}\n${conversation.lines.length} 句 / 总计 ${total}s / 首字 ${ttft}s`,
);
if (conversation.shouldEnd) console.log('有人想收场了，提前停了。');
console.log();
