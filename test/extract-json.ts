import {
  IncrementalJsonExtractor,
  coerceToJson,
  extractJsonObject,
} from '../src/extract-json';

/**
 * 离线单测 coerceToJson。用例取自实际抓到的失败原文，外加几个边界情况。
 * 不烧 token，跑得快，改 extractor 后先过这里。
 */
const cases: Array<{ name: string; input: string; shouldParse: boolean }> = [
  {
    name: '干净 JSON',
    input: '{"text":"a","wantsToEnd":false}',
    shouldParse: true,
  },
  {
    name: '闭合围栏',
    input: '```json\n{"text":"a","wantsToEnd":false}\n```',
    shouldParse: true,
  },
  {
    name: '不闭合围栏（实测原文形态）',
    input: '```json\n{"text":"这个……我这边看到的是，千分之三","thought":null,"wantsToEnd":false}',
    shouldParse: true,
  },
  {
    name: '散文前缀 + JSON（自带 transform 处理不了的）',
    input:
      '我来追踪一下当前场景：林悦在直接问我。\n\n{"text":"我这边看到的是","thought":null,"wantsToEnd":false}',
    shouldParse: true,
  },
  {
    name: '散文前缀 + 围栏 + JSON',
    input: '好的，我来回答：\n```json\n{"text":"a","wantsToEnd":true}\n```\n希望有帮助。',
    shouldParse: true,
  },
  {
    name: '字符串里有裸换行（JSON 非法但意图明确）',
    input: '{"text":"第一行\n第二行","wantsToEnd":false}',
    shouldParse: true,
  },
  {
    name: '字符串里有转义引号',
    input: '{"text":"他说\\"不签字\\"，然后走了","wantsToEnd":false}',
    shouldParse: true,
  },
  {
    name: '字符串里有大括号',
    input: '{"text":"配置写成 {a:1} 就行","wantsToEnd":false}',
    shouldParse: true,
  },
  {
    name: '嵌套对象',
    input: '{"text":"a","meta":{"k":{"deep":1}},"wantsToEnd":false}',
    shouldParse: true,
  },
  {
    name: '被截断（救不回来，应返回不可解析）',
    input: '{"text":"这个数字是我们这边按当前测试环境跑出来的，可能……只能算乐观口径',
    shouldParse: false,
  },
  {
    name: '纯拒演散文，无 JSON',
    input: '我作为一个 AI 助手，不能扮演虚构角色。如果你想写剧本，我可以帮你分析。',
    shouldParse: false,
  },
];

let pass = 0;
for (const c of cases) {
  const out = coerceToJson(c.input);
  let parsed = false;
  try {
    JSON.parse(out);
    parsed = true;
  } catch {
    /* noop */
  }

  const good = parsed === c.shouldParse;
  if (good) pass++;
  console.log(
    `${good ? '✓' : '✗'} ${c.name.padEnd(34)} 期望可解析=${c.shouldParse} 实际=${parsed}`,
  );
  if (!good) console.log(`    输入: ${JSON.stringify(c.input.slice(0, 70))}`);
  if (!good) console.log(`    输出: ${JSON.stringify(out.slice(0, 70))}`);
}

// 顺带验证内容正确性，不只是"能解析"
const withNewline = JSON.parse(
  coerceToJson('{"text":"第一行\n第二行","wantsToEnd":false}'),
) as { text: string };
const newlineOk = withNewline.text === '第一行\n第二行';
console.log(`${newlineOk ? '✓' : '✗'} 裸换行修复后内容保持原样`);

const withBrace = JSON.parse(coerceToJson('{"text":"配置写成 {a:1} 就行","wantsToEnd":false}')) as {
  text: string;
};
const braceOk = withBrace.text === '配置写成 {a:1} 就行';
console.log(`${braceOk ? '✓' : '✗'} 字符串内大括号没有提前截断`);

// 括号配对扫描本身
const balanced = extractJsonObject('前缀 {"a":{"b":2}} 后缀');
console.log(`${balanced === '{"a":{"b":2}}' ? '✓' : '✗'} 括号配对扫描取到完整对象`);

// ── 流式提取器 ──────────────────────────────────────────────
// 按不同粒度切块喂进去，结果必须和一次性喂完全一致。真实流里的分块边界
// 是任意的：围栏可能被切成 ``` + json，字符串可能在转义符中间断开。

console.log('\n流式提取器：');

/** 把整段文本按给定块长切开喂进去，返回拼出来的输出。 */
function feed(text: string, chunkSize: number): string {
  const ex = new IncrementalJsonExtractor();
  let out = '';
  for (let i = 0; i < text.length; i += chunkSize) {
    out += ex.push(text.slice(i, i + chunkSize));
  }
  return out + ex.end();
}

const streamCases: Array<{ name: string; input: string; expect: unknown }> = [
  {
    name: '干净 JSON',
    input: '{"text":"a","wantsToEnd":false}',
    expect: { text: 'a', wantsToEnd: false },
  },
  {
    name: '闭合围栏',
    input: '```json\n{"text":"a","wantsToEnd":true}\n```',
    expect: { text: 'a', wantsToEnd: true },
  },
  {
    name: '不闭合围栏',
    input: '```json\n{"text":"这个……我这边看到的是","wantsToEnd":false}',
    expect: { text: '这个……我这边看到的是', wantsToEnd: false },
  },
  {
    name: '散文前缀',
    input: '我来追踪一下场景：\n\n{"text":"我这边看到的是","wantsToEnd":false}',
    expect: { text: '我这边看到的是', wantsToEnd: false },
  },
  {
    name: '收尾后还有散文',
    input: '{"text":"a","wantsToEnd":false}\n```\n希望有帮助。',
    expect: { text: 'a', wantsToEnd: false },
  },
  {
    name: '字符串内裸换行',
    input: '{"text":"第一行\n第二行","wantsToEnd":false}',
    expect: { text: '第一行\n第二行', wantsToEnd: false },
  },
  {
    name: '字符串内转义引号',
    input: '{"text":"他说\\"不签字\\"，然后走了","wantsToEnd":false}',
    expect: { text: '他说"不签字"，然后走了', wantsToEnd: false },
  },
  {
    name: '字符串内大括号',
    input: '{"text":"配置写成 {a:1} 就行","wantsToEnd":false}',
    expect: { text: '配置写成 {a:1} 就行', wantsToEnd: false },
  },
  {
    name: '嵌套对象',
    input: '{"text":"a","meta":{"k":{"deep":1}},"wantsToEnd":false}',
    expect: { text: 'a', meta: { k: { deep: 1 } }, wantsToEnd: false },
  },
];

// 逐字（1）最容易暴露跨块状态 bug；3 会把 ```json 切成 ``` + jso + n\n
const GRAINS = [1, 2, 3, 7, 1000];
let streamPass = 0;

for (const c of streamCases) {
  const results = GRAINS.map((g) => feed(c.input, g));
  const allSame = results.every((r) => r === results[0]);

  let parsed: unknown = null;
  let ok = false;
  try {
    parsed = JSON.parse(results[0]!);
    ok = JSON.stringify(parsed) === JSON.stringify(c.expect);
  } catch {
    /* noop */
  }

  const good = allSame && ok;
  if (good) streamPass++;
  console.log(`  ${good ? '✓' : '✗'} ${c.name.padEnd(20)} 各粒度一致=${allSame}`);
  if (!good) {
    console.log(`      期望 ${JSON.stringify(c.expect)}`);
    console.log(`      实际 ${JSON.stringify(parsed)}`);
    GRAINS.forEach((g, i) => {
      if (results[i] !== results[0]) {
        console.log(`      粒度 ${g} 不一致: ${JSON.stringify(results[i])}`);
      }
    });
  }
}

// 截断：括号配不平，complete 必须是 false，上层据此重试
const truncated = new IncrementalJsonExtractor();
truncated.push('{"text":"这个数字是我们这边按当前测试环境');
const truncOk = !truncated.complete;
console.log(`  ${truncOk ? '✓' : '✗'} 截断时 complete=false（上层据此重试）`);

// 收尾后不再吐东西，避免把后续散文混进 JSON
const done = new IncrementalJsonExtractor();
done.push('{"a":1}');
const afterEnd = done.push('后面还有一堆散文 {"b":2}');
const afterOk = afterEnd === '' && done.complete;
console.log(`  ${afterOk ? '✓' : '✗'} 顶层对象收尾后丢弃一切后续内容`);

const streamTotal = streamCases.length;
const allOk =
  pass === cases.length &&
  newlineOk &&
  braceOk &&
  streamPass === streamTotal &&
  truncOk &&
  afterOk;

console.log(
  `\n非流式 ${pass}/${cases.length}　流式 ${streamPass}/${streamTotal}　边界 ${
    (truncOk ? 1 : 0) + (afterOk ? 1 : 0)
  }/2`,
);
process.exit(allOk ? 0 : 1);
