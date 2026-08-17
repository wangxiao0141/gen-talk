import { Screenplay } from '../src/screenplay';
import { silenceExpectedWarnings } from '../src/warnings';
import { scene } from '../examples/scene';

silenceExpectedWarnings();

/**
 * 追一次 nextBeat：要 N 句，实际封住几句，每句什么时候被封。
 *
 * 起因：要 6 句只封住 3 句，且第 4 句在屏幕上流了一半就消失。
 * 想看清 seal 到底在哪一步返回了 false。
 */
const target = Number(process.argv[2] ?? 6);

const s = new Screenplay({
  scene,
  onRetry: (e, i) => console.log(`[重试 ${i}] ${e.message.slice(0, 80)}`),
});

const started = Date.now();
const at = () => `${((Date.now() - started) / 1000).toFixed(1)}s`;

const { lines, meta } = await s.nextBeat(target, {
  onLineStart: ({ index, speaker }) =>
    console.log(`  ${at()} line-start  index=${index} ${speaker.name}`),
  onLine: (line) =>
    console.log(
      `  ${at()} line       index=${line.index} ${line.speakerName} wantsToEnd=${line.wantsToEnd} action=${JSON.stringify(line.action)}`,
    ),
});

console.log(`\n要 ${meta.target} 句，封住 ${lines.length} 句，用了 ${at()}`);
console.log(`plan: ${meta.plan}`);
