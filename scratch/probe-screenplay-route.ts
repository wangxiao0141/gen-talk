import { scene } from '../examples/scene';
import type { ScreenplayRequest, TalkEvent } from '../lib/protocol';

/**
 * 打一次 /api/screenplay，把事件流按类型统计出来。
 *
 * 验的是界面走的那条路：请求体形状、NDJSON 事件序列、meta 能不能被 UI 读。
 *
 *   ./node_modules/.bin/tsx scratch/probe-screenplay-route.ts 4 4
 */
const turns = Number(process.argv[2] ?? 4);
const beatTarget = Number(process.argv[3] ?? 4);
const base = process.env.PROBE_BASE ?? 'http://localhost:3000';

const body: ScreenplayRequest = { scene, transcript: [], turns, beatTarget };

const res = await fetch(`${base}/api/screenplay`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

console.log('HTTP', res.status, res.headers.get('content-type'));
if (!res.ok || !res.body) {
  console.log(await res.text());
  process.exit(1);
}

const reader = res.body.getReader();
const dec = new TextDecoder();
let buf = '';
const counts: Record<string, number> = {};

for (;;) {
  const { done, value } = await reader.read();
  if (done) break;
  buf += dec.decode(value, { stream: true });
  const parts = buf.split('\n');
  buf = parts.pop() ?? '';

  for (const p of parts) {
    if (!p.trim()) continue;
    const ev = JSON.parse(p) as TalkEvent;
    counts[ev.type] = (counts[ev.type] ?? 0) + 1;

    // line-delta 太多，不逐条打。
    if (ev.type === 'line-delta') continue;

    if (ev.type === 'line-start') {
      console.log(` line-start  index=${ev.index} ${ev.speakerName} policy=${ev.meta.policy}`);
    } else if (ev.type === 'line') {
      console.log(
        ` line        index=${ev.line.index} ${ev.line.speakerName}: ${ev.line.text.slice(0, 26)} / intent=${String(ev.meta.intent).slice(0, 18)}`,
      );
    } else {
      console.log(` ${ev.type}        ${JSON.stringify(ev).slice(0, 120)}`);
    }
  }
}

console.log('\n事件计数:', counts);
