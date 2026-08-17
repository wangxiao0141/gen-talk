import { Screenplay } from '../src/screenplay';
import { silenceExpectedWarnings } from '../src/warnings';
import { directorLine } from '../src/director';
import { scene } from '../examples/scene';

silenceExpectedWarnings();

/**
 * 验单 agent 那条路认不认导演插话。
 *
 * 先生成两句，然后往 transcript 里塞一条导演指令，看后面几句是否照办。
 * beatPrompt 里那条"标着导演的行是场外指令"的分支只有这条路会走到。
 */
const s = new Screenplay({ scene, beatTarget: 2 });
await s.nextBeat(2);

for (const l of s.lines) console.log(`  ${l.speakerName}：${l.text}`);

// 一条内容很具体的指令，好判断模型有没有照办。
const note = '让周然突然提起她今晚必须六点走，这件事之前没人知道。';
const resumed = Screenplay.restore(
  {
    scene,
    transcript: [...s.lines, directorLine(s.lines.length, note)],
    lastSpeakerId: null,
  },
  { beatTarget: 3 },
);

console.log(`\n[导演插话] ${note}\n`);

const { lines, meta } = await resumed.nextBeat(3);
for (const l of lines) console.log(`  ${l.speakerName}：${l.text}`);

console.log(`\nplan: ${meta.plan}`);
const hit = lines.some((l) => /六点|6 ?点/.test(l.text));
console.log(`\n指令是否被照办（台词里出现"六点"）：${hit ? '是 ✓' : '否 ✗'}`);
