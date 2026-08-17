import {
  MAX_BEAT_LINES,
  MODELS,
  Screenplay,
  silenceExpectedWarnings,
} from '../src/index';
import type { Effort, ModelId } from '../src/index';
import { scene } from './scene';

silenceExpectedWarnings();

/**
 * 单 agent 群戏：一次调用产出一整段，模型自己兼任导演和所有演员。
 *
 *   pnpm screenplay                              12 句，默认每段 6 句
 *   pnpm screenplay 20                           20 句
 *   pnpm screenplay 12 claude-sonnet-5           换模型
 *   pnpm screenplay 12 gpt-5.6-luna low          再指定思考强度
 *   pnpm screenplay 24 gpt-5.6-luna low 12       每段一次要 12 句（上限）
 *
 * 想对比多 agent 那条路，跑 `pnpm demo` 同样的句数，看输出里的调用次数和总耗时。
 */
const turns = Number(process.argv[2] ?? 12);
const model = process.argv[3] as ModelId | undefined;
const effort = process.argv[4] as Effort | undefined;
const beatTarget = process.argv[5] ? Number(process.argv[5]) : undefined;

if (!process.env.AI_API_KEY) {
  console.error('缺少 AI_API_KEY。把 .env.example 复制成 .env 并填好。');
  process.exit(1);
}
if (model && !MODELS.includes(model)) {
  console.error(`未知模型 ${model}。可用：\n  ${MODELS.join('\n  ')}`);
  process.exit(1);
}
if (beatTarget !== undefined && (beatTarget < 1 || beatTarget > MAX_BEAT_LINES)) {
  console.error(`beatTarget 要在 1..${MAX_BEAT_LINES} 之间。`);
  process.exit(1);
}

const screenplay = new Screenplay({
  scene,
  model,
  effort,
  beatTarget,
  onRetry: (err, attempt) => {
    const first = err.message.split('\n')[0] ?? err.message;
    process.stdout.write(`\n\x1b[33m[重试 ${attempt}] ${first.slice(0, 70)}\x1b[0m\n`);
  },
});

const head = [
  '单 agent',
  model ?? '默认模型',
  effort ? `思考=${effort}` : '思考=low',
  `每段 ${beatTarget ?? 6} 句`,
]
  .filter(Boolean)
  .join(' / ');
console.log(`\n《${scene.title}》  ${head} / 共 ${turns} 句\n${'─'.repeat(60)}\n`);

const started = Date.now();
let firstDeltaAt: number | null = null;
let beats = 0;

await screenplay.run(turns, {
  // 说话人一定下来就打名字，台词随后逐字续在同一行。整段是一次调用产出的，
  // 但流式还是逐句到达，所以命令行看起来和多 agent 那条路没区别。
  onLineStart: ({ speaker }) => {
    process.stdout.write(`\x1b[1m${speaker.name}\x1b[0m\n  `);
  },
  onDelta: ({ delta }) => {
    firstDeltaAt ??= Date.now();
    process.stdout.write(delta);
  },
  onLine: (line, meta) => {
    const bits: string[] = [];
    if (line.emotion) bits.push(line.emotion);
    if (line.action) bits.push(line.action);
    process.stdout.write('\n');
    if (bits.length) process.stdout.write(`  \x1b[90m（${bits.join('，')}）\x1b[0m\n`);
    if (line.thought) process.stdout.write(`  \x1b[90m心里：${line.thought}\x1b[0m\n`);
    if (meta.intent) process.stdout.write(`  \x1b[90m意图：${meta.intent}\x1b[0m\n`);
    process.stdout.write('\n');
  },
  // 立了占位却没过校验的句子。命令行没法把已经打出来的字收回去，
  // 所以明确标一行，免得把废弃的半截台词当成正文读。
  onLineDrop: ({ index }) => {
    process.stdout.write(
      `\x1b[31m  ↑ 第 ${index + 1} 句没过校验，作废（下一段会重新生成）\x1b[0m\n\n`,
    );
  },
  onBeat: (lines, meta) => {
    beats++;
    const t = ((Date.now() - started) / 1000).toFixed(1);
    process.stdout.write(
      `\x1b[90m── 第 ${beats} 段：要 ${meta.target} 句、给了 ${lines.length} 句，累计 ${t}s\x1b[0m\n`,
    );
    if (meta.plan) process.stdout.write(`\x1b[90m   这段的安排：${meta.plan}\x1b[0m\n`);
    process.stdout.write('\n');
  },
  onError: (err, at) => {
    console.error(
      `\x1b[31m第 ${at + 1} 句往后那一段失败了，前面的内容保留：${err.message.split('\n')[0]}\x1b[0m\n`,
    );
  },
});

const total = ((Date.now() - started) / 1000).toFixed(1);
const ttft = firstDeltaAt ? ((firstDeltaAt - started) / 1000).toFixed(1) : '-';
const n = screenplay.lines.length;
console.log(
  `${'─'.repeat(60)}\n${n} 句 / ${beats} 次调用 / 总计 ${total}s / 首字 ${ttft}s` +
    (n ? ` / 平均 ${(Number(total) / n).toFixed(1)}s 每句` : ''),
);
if (screenplay.shouldEnd) console.log('有人想收场了，提前停了。');
console.log();
