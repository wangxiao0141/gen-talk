# gen-talk

多角色对话生成。给一段前置剧情和一组各有私心的角色，生成他们之间的对话。

两条路都实现了，界面上可以随时切换，产出的数据结构完全一样：

- **多 agent**（`Conversation`）：每个角色一次独立调用，只拿到自己该知道的东西。信息隔离是架构保证的。一次调用推进一句。
- **单 agent**（`Screenplay`）：一个模型兼任导演和所有演员，一次调用写出连续好几句。快 3 倍多，能做跨句呼应，代价是信息隔离降级成提示词约束。

基于 Vercel AI SDK v7 的 structured output，支持本机 Codex CLI 和自建 OpenAI 兼容端点。带一个 Next.js 界面。

环境要求：Node.js 24、pnpm 11。版本分别由 `.node-version` 和 `packageManager` 固定。

## 跑起来

```bash
cp .env.example .env   # 使用兼容 API 时填写 AI_BASE_URL 和 AI_API_KEY
pnpm dev               # 界面，http://127.0.0.1:3000；默认走兼容 API
pnpm demo              # 多 agent，12 句，导演调度
pnpm screenplay        # 单 agent，12 句，一次调用出一段
```

界面的“模型来源”可以随时切换：

- **本地 Codex**：复用 `codex login` 的登录状态，不需要 `.env`。第一版只支持单 agent；模型和思考强度从当前 Codex CLI 的内置目录读取，也可以选择 Codex 默认。为避免把本地 agent 暴露到网络，这条路只在 `next dev` 中启用，`pnpm dev` 固定监听 `127.0.0.1`，生产环境直接关闭该路由。
- **兼容 API**：复制 `.env.example` 为 `.env`，填写 `AI_BASE_URL` 和 `AI_API_KEY`。保留单 agent、多 agent、模型、思考强度和温度设置。

本地 Codex 每次生成都会启动一个临时的 `codex exec`：不保存会话，在临时目录运行，只读沙箱，禁止审批，忽略个人配置/规则/MCP，只继承登录、网络和临时目录所需的环境变量，并用 JSON Schema 校验最终台词。模型目录来自 CLI 内置清单，具体账号权限会在执行时由 Codex 确认。第一版在进程结束后一次性显示这一段，不保证逐 token 流式。

本地 Codex 仍是 agent：只读沙箱会阻止写入，但不把读取能力等同于“无工具模型”。因此该模式仅用于当前电脑上的可信场景和台词输入，不应通过代理或手动改监听地址的方式暴露给其他用户。

命令行还能换策略、模型和思考强度：

```bash
pnpm demo 20 bidding
pnpm demo 12 director claude-opus-5
pnpm demo 12 director gpt-5.6-sol high

pnpm screenplay 20                      # 20 句
pnpm screenplay 12 claude-sonnet-5      # 换模型
pnpm screenplay 24 gpt-5.6-luna low 12  # 每次调用要 12 句（上限）
```

其他脚本：

```bash
pnpm check          # oxfmt + oxlint + 类型 + 测试 + production build
pnpm test           # Vitest + 原有纯契约测试，不烧 token
pnpm test:coverage  # 生成覆盖率报告
pnpm probe          # 各模型的 schema 符合率（真实调用，会产生费用）
pnpm failure-rate   # 长 transcript 失败率（真实调用，会产生费用）
```

本地 production 模式先运行 `pnpm build`，再运行 `pnpm start`。开发和 production
都固定监听 `127.0.0.1`；健康检查为 `http://127.0.0.1:3000/api/health`。

## 多 agent 用法

```ts
import { Conversation } from './src/index';

const conversation = new Conversation({
  scene: {
    premise: '上线前夜，QA 报了个 P0，会议室里三个人要定下来周一上不上。',
    characters: [
      {
        id: 'lin',
        name: '林悦',
        persona: '产品负责人，项目是她立的项。',
        goal: '让版本按时上线，而且要别人主动同意。',
        secrets: ['她已经跟老板保证过周一必上。'],
      },
      // ...
    ],
  },
});

const { line, meta } = await conversation.nextLine();
// line: { speakerName, text, thought, emotion, action, addressedTo, wantsToEnd }
// meta: { policy, reason, intent, model }  ← reason 是导演的调度理由，调试用
```

一次一句是核心。`run(n, hooks)` 只是循环封装，有人 `wantsToEnd` 就提前停；某句彻底失败时不抛异常，已生成的部分照常返回，通过 `onError` 报出来。

## 流式

台词逐字返回。内部一律走 `streamText`，不维护流式和非流式两套代码——不传 `onDelta` 时行为跟以前一样。

```ts
await conversation.run(8, {
  onSpeaker: (speaker, meta) => {
    /* 调度出结果，台词还没开始。先立占位 */
  },
  onDelta: (delta) => {
    /* text 每长出一截 */
  },
  onLine: (line, meta) => {
    /* 校验过的完整对象，含 thought/emotion/action */
  },
});
```

`onSpeaker` 有个容易踩的语义：**它每次「尝试」都会触发，不是每句一次。** 解析失败或拒演会重试，重试时 `onDelta` 从头再来一遍，所以它兼作重置信号——收到就要清空这一句已拼出的文本，否则同一句会被拼两遍。`examples/demo.ts` 和 `lib/use-talk.ts` 都按这个约定处理了。

HTTP 那层是 NDJSON，一句的事件序列是 `line-start` → `line-delta` × N → `line`。实测首字 2.0s，之前是整句憋完才出现。

单 agent 那条路发的是同一套事件（多一条 `line-drop` 和一条 `beat`），所以客户端不用为两条路分叉——`lib/use-talk.ts` 里只有请求体和端点是分的。它一次调用写好几句，但流式仍然是逐句到达的，命令行上看不出区别。

一个流式救不了的地方：**导演调度是每句台词前的串行阻塞调用。** 实测时间线里第一句 2.9s 结束、第二句的 `line-start` 要到 5.4s 才出现，中间 2.5 秒屏幕上什么都不动。想压掉这段就把导演换成 `claude-haiku-4-5`（约 2s，只判断谁说话不产出台词），或者换 `round-robin`（零额外调用）。

续写：

```ts
const state = conversation.dump(); // 可直接 JSON.stringify 存库
const resumed = Conversation.restore(state, { policy: 'bidding' });
```

## 单 agent 用法

一个模型兼任导演和所有演员，一次调用写出连续一段。API 形状跟 `Conversation` 平行：

```ts
import { Screenplay } from './src/index';

const screenplay = new Screenplay({ scene, beatTarget: 6 });

const { lines, meta } = await screenplay.nextBeat();
// lines: DialogueLine[]  ← 和 Conversation 产出的完全同一种结构
// meta:  { policy: 'screenplay', plan, target, produced, model }
//        plan 是模型自己写的"这段打算怎么走"，调试用

await screenplay.run(14, { onLineStart, onDelta, onLine, onLineDrop, onBeat });
```

`run(n)` 自动多调几次凑够 n 句（`nextBeat` 单次上限 12 句）。`ConversationState` 两条路通用，所以 `dump()` / `restore()` 可以互相接——先用单 agent 快速铺开一段，再切到多 agent 逐句打磨，是可行的。

同一场景生成 14 句的实测对比（`gpt-5.6-luna`、`effort='low'`，各跑一次）：

|                        | 调用次数 | 总耗时 | 每句均摊 |
| ---------------------- | -------- | ------ | -------- |
| 多 agent（`director`） | 28       | 87.3s  | 6.2s     |
| 单 agent（每段 12 句） | 2        | 27.7s  | 2.0s     |

差距主要来自调用次数：导演策略每句要两次串行调用（挑人 + 产出台词），单 agent 一次调用出一整段。句数越多差距越大。

**代价是信息隔离。** 见下一节。

## 信息隔离

多 agent 那条路的核心：**每个角色只拿到自己该知道的东西。**

| 字段                      | 本人       | 其他角色 | 导演 |
| ------------------------- | ---------- | -------- | ---- |
| `persona`                 | ✅         | —        | ✅   |
| `publicProfile`           | —          | ✅       | ✅   |
| `goal`                    | ✅         | ❌       | ✅   |
| `secrets`                 | ✅         | ❌       | ❌   |
| `thought`（历史台词里的） | 只有自己的 | ❌       | ❌   |

`publicProfile` 不填就等于 `persona`。要藏人设就填它。

导演能看到所有人的 `goal`，这是他能制造冲突的前提；但看不到 `secrets`，所以不会替角色决定什么时候摊牌。

**单 agent 那条路守不住这张表。** 一个模型要同时写所有人，就必须拿到所有人的 `goal` 和 `secrets`，历史台词里的 `thought` 也是全给（藏起来它反而接不上自己前面埋的心思）。所以那边的隔离只能靠提示词约束：`src/screenplay-prompt.ts` 里有一整块专门压这件事，规则是"一个角色只能根据他自己知道的 + 他刚刚听见的来反应"。

这条约束是软的。模型会犯的典型错误是让 B 回应 A 心里想的那句话，或者让 B 顺着只有 A 知道的秘密往下说。要架构级的隔离就用多 agent。

## 三种调度策略（只适用于多 agent）

单 agent 那条路的调度是模型在同一次调用里自己做的，没有 `policy` 可选。

| `policy`      | 每句额外调用 | 说明                                                    |
| ------------- | ------------ | ------------------------------------------------------- |
| `round-robin` | 0            | 按 `characters` 顺序轮。便宜，但像会议发言。            |
| `director`    | 1            | 默认。导演挑人并给出这句话的 `intent`。                 |
| `bidding`     | N-1（并行）  | 每个角色自报发言欲望 0-10，最高的说。抢话感最强，最贵。 |

第一句固定由 `characters[0]` 开场，没有上下文可供调度。

竞价模式下，上一句刚说完的人不参与报价（避免自己接自己）；某个角色报价失败只让他这轮弃权，全员失败才退回轮流。

## 端点与模型

`AI_BASE_URL` 指向一个 OpenAI 兼容代理，`/v1/models` 上有 15 个：

```
claude-opus-5    claude-opus-4-8  claude-opus-4-7  claude-opus-4-6  claude-opus-4-5
claude-sonnet-5  claude-sonnet-4-6  claude-sonnet-4-5  claude-haiku-4-5
gpt-5.6-luna  gpt-5.6-sol  gpt-5.6-terra  gpt-5.5  gpt-5.4
```

实测单次调用耗时（2026-08-16，同一提示词各跑两次）：

| 模型                                             | 耗时                                               |
| ------------------------------------------------ | -------------------------------------------------- |
| `gpt-5.6-terra` / `gpt-5.5` / `claude-haiku-4-5` | ~2s                                                |
| `gpt-5.6-sol` / `claude-opus-5`                  | ~2.2s                                              |
| `claude-sonnet-5`                                | ~3.2s                                              |
| `gpt-5.6-luna`                                   | 约 3.4s（`effort='low'`）／**9–18s（不指定强度）** |

默认台词和导演都用 `gpt-5.6-luna`，思考强度默认 `'low'`。

**`effort` 默认值是 `'low'` 而不是 `'none'`，这条别改错。** `'none'` 的含义是"请求体里不发 `reasoning_effort`"，而 `gpt-*` 在没有这个参数时会自己决定要不要推理——luna 尤其激进，实测跑出过 9.5s（推理 144 token）和 18.1s（推理 831 token）。给了 `'low'` 之后是 3.3s / 3.6s、推理 0。所以对 luna 来说，「不指定」是最慢的选项，`'low'` 才是最快的。面板上这两个选项的措辞刻意写清楚了这件事。

`claude-*` 那边代理不报 `reasoning_tokens`，给 `'low'` 无害；但 `'high'` 会让输出暴涨（实测 completion 从 242 涨到 1931 token）纯拖慢。所以 `'low'` 是两个系列共同的最优默认。

两点注意：

- 端点是**明文 HTTP**，key 和全部对话内容在链路上不加密。放到公网环境前换 HTTPS 或加一层代理。
- `/api/talk` 和 `/api/screenplay` 不提供公网账号鉴权，因此应用把“只允许当前电脑访问”作为硬边界：启动脚本固定绑定 `127.0.0.1`，Route Handler 也拒绝非回环 URL。不要通过代理或改监听地址对外暴露；若要部署，必须先补认证、限流和 HTTPS。

## 这个端点上的坑（都是实测的）

写这套东西时踩到的，按解决顺序记，改代码前先看这段。

**1. `generateObject` 在 v7 已废弃。** `dist/index.d.ts` 里明确标了 `@deprecated Use generateText with an output setting instead.`，结构化输出走 `generateText` + `output: Output.object({ schema })`。另外顶层 `system` 改名 `instructions`。

**2. `supportsStructuredOutputs: false` 不是"把 schema 注入提示词"，而是把 schema 丢掉。** `@ai-sdk/openai-compatible` 会把 `{type:'json', schema}` 降级成 `{type:'json_object'}`（见该包 `chat/openai-compatible-chat-language-model.ts` 的 `response_format` 分支）——模型被告知"要返回 JSON"，但没被告知"返回哪个 JSON"。裸接的结果是两个系列都 0/3。

**3. 这个代理上只有 `gpt-*` 真正执行 `json_schema`，`claude-*` 不执行**，而且发了 `json_schema` 反而会让它返回散文。所以 `gpt` 开原生约束，`claude` 走 `json_object` + schema 进提示词（`src/json-mode.ts`）。补上后 18/18 全部符合。

**4. 代理会静默接受任何未知参数。** 传 `totally_bogus_param_xyz` 也是 HTTP 200。所以"请求成功"完全不能证明某个参数被支持了，只能看输出变化。

**5. 自带的 `extractJsonMiddleware()` 两个需求只能满足一个。** 它的默认 transform 只剥首尾的 markdown 围栏。实测失败有三种，它只能处理第一种：

| 形态                                | 自带 transform | 本项目的提取器 |
| ----------------------------------- | -------------- | -------------- |
| ` ```json ` 围栏包裹（有时不闭合）  | ✅             | ✅             |
| 散文前缀 + JSON（`^` 锚点匹配不上） | ❌             | ✅             |
| JSON 被截断                         | ❌             | ❌（只能重试） |

传自定义 `transform` 能解决第二种，但会踩到另一个坑：它因此切到 `buffering` 模式（源码里 `phase: hasCustomTransform ? 'buffering' : 'prefix'`），整段文本攒到 `text-end` 才吐——**流式直接没了**。所以自带那个中间件在"处理散文前缀"和"支持流式"之间只能选一个。

`src/json-mode.ts` 自己实现了整个中间件，`src/extract-json.ts` 提供两个提取器：`coerceToJson`（非流式，括号配对扫描）和 `IncrementalJsonExtractor`（流式，跨块维护字符串状态、丢掉第一个 `{` 之前和顶层 `}` 之后的一切）。`pnpm test:contract` 覆盖 22 个提取器用例，流式的部分按 1/2/3/7/1000 字符五种粒度切块喂，结果必须完全一致——逐字粒度最容易暴露跨块状态 bug。

**6. `maxRetries` 不覆盖解析失败。** 解析失败时 HTTP 是 200，SDK 认为调用成功，直接抛 `NoObjectGeneratedError`，一次重试都不做。而 `repairText` 只存在于已废弃的 `generateObject`/`streamObject`，`generateText` 上没有。所以重试得自己写（`src/retry.ts`）。

**7. 这个代理的 claude 后端注入了一层 agent 人设（自称 Kiro）**，`secrets` 机制会被读成"帮我骗人"，模型于是跳出角色说自己是 AI 助手。把提示词明确框成"编剧写虚构剧本"后，拒演从 2/10 降到 0/20。schema 校验管不了这个——模型会规规矩矩填好 JSON，但 `text` 里写的是"我不能扮演"，所以还要在拿到结果后检查一次（`looksLikeRefusal`）。

**8. 偶发 `empty response`**，实测约 1/16，重试即恢复。这个是传输层错误，`maxRetries` 管得着，默认给了 4。

**9. `gpt-*` 不指定 `reasoning_effort` 会自己放开推理。** 见上面「端点与模型」那节——这是 luna 慢的唯一原因，也是 `DEFAULT_EFFORT = 'low'` 的理由。竞价模式尤其要注意：它每句 N-1 次并行调用，不传 effort 一句就能拖到十几秒。

单次成功率（长 transcript、`maxRetries: 0`、无解析重试）：sonnet-5 约 9/10，haiku-4-5 约 9/10。叠上 `parseAttempts: 3` 后 10 句连跑零重试零失败。想自己复现就跑 `pnpm failure-rate`。

### 单 agent 那条路上另外踩到的

**10. `Output.array()` 的 `elementStream` 做不到逐字流式。** 它只在一个元素完整校验通过之后才吐出来（源码 `createElementStreamTransform` 里 `publishedElements` 那段），所以用它写"一次调用出多句"，用户看到的是一句一句整块蹦出来，没有逐字效果。

改用 `Output.object({ schema: z.object({ lines: z.array(...) }) })` + `partialOutputStream`：`parsePartialOutput` 给的是**未经校验的 deep partial**，正在写的那句能拿到半截 `text`，diff 出增量就有逐字流式了。代价是要自己判断元素何时写完——第 i 个元素只有在第 i+1 个开始写的时候才算完整，所以流式阶段只能封到 `length - 1`，最后一个等 `result.output`。

**11. 数组 schema 是一荣俱荣的。** 数组里任何一个元素校验不过，整个 `parse` 都会抛 `NoObjectGeneratedError`，哪怕前面九个都是好的。实测遇到过要 6 句、只拿到 3 句的情况。

所以拿到这个错误时不能直接放弃：`NoObjectGeneratedError` 带着原始 `text`，重新 `JSON.parse` 一遍，逐个元素单独校验，能用的照常用（`src/screenplay.ts` 的 `salvage`）。同时要区分两种失败——原文是合法 JSON 说明只是结构问题、元素都完整；原文解析不了说明被截断，流式阶段封住的就是全部。

**12. 流式发出去的占位要能撤回。** `line-start` 是在台词还没写完时就发的，那会儿还不知道这一句能不能过校验。多 agent 那边重试会用同一个 index 再发一次，客户端覆盖掉就行；但单 agent 一次写好几句，中间某句要是废了，它和它后面已经立了占位的句子都不会有 `line` 事件——不撤的话界面上会永久留着一条转圈的半截台词。所以协议上加了 `line-drop`。

**13. 模型会把字面量 `"null"` 填进可空字段。** schema 说 `action` 可以为 null，模型于是填了个 `"null"` 字符串，界面上就渲染出「（冷硬，null）」。`normalizeNulls` 把 `"null"` / `"undefined"` / `"无"` / 空串归一成真正的 null，只动 `thought` / `emotion` / `action`——`text` 不碰，台词里真写了 null 也是台词。

## 结构

```
src/types.ts        Character / Scene / DialogueLine / ConversationOptions
src/model-ids.ts    模型清单、实测耗时、默认值。零 import、零副作用，浏览器侧可安全值导入
src/model.ts        provider 构造 + 中间件组装 + effortOptions（读 process.env，仅服务端）
src/json-mode.ts    中间件：schema 进提示词 + 非流式抠 JSON + 流式增量抠 JSON
src/extract-json.ts coerceToJson（非流式）和 IncrementalJsonExtractor（流式）
src/retry.ts        解析失败与拒演的重试（SDK 的 maxRetries 不覆盖这两种）
src/warnings.ts     静音一条预期内的 SDK 警告，其他照常打印
src/limits.ts       单 agent 的句数上限。同样零 import，面板要拿它当滑块范围
src/schema.ts       zod schema：台词、导演决定、竞价、一整段（beatSchema）
src/prompt.ts       提示词组装 + 信息隔离（renderTranscript 的 viewerId 决定谁能看到 thought）
                    REGISTER 是语感指导，只在产出台词时带上

src/engine.ts            Conversation —— 多 agent，一次调用一句
src/screenplay.ts        Screenplay —— 单 agent，一次调用一段
src/screenplay-prompt.ts 全知编剧的提示词，含那块压不住也得写的信息隔离约束

app/api/talk/       多 agent 的 NDJSON 接口，服务端不存状态，每次带完整 transcript
app/api/screenplay/ 单 agent 的，事件流跟上面完全一样，客户端不用分支
lib/protocol.ts     请求/事件类型（line-start / line-delta / line / line-drop / beat）
                    TalkMode 决定界面走哪条路
lib/settings.ts     面板参数、模型耗时提示、effort 警告
components/         界面
examples/           示例场景 + 命令行（逐字打印，命令行也能验收流式）
test/               不烧 token 的单测
scratch/            对着真实端点的测量脚本
```

## 项目文档

- [项目总览](docs/00-项目总览.md)
- [技术架构](docs/01-技术架构.md)
- [接口与事件契约](docs/02-接口与事件契约.md)
- [安全与运行](docs/03-安全与运行.md)
- [测试与验收](docs/04-测试与验收.md)

## 关于 AI SDK 版本

装的是 `ai@7.0.66`。这个 SDK 迭代很快，接口会改名和废弃——**别凭记忆写**。`ai` 包把版本匹配的完整文档打进了 `node_modules/ai/docs/`，源码在 `node_modules/ai/src/`，这两处永远跟装的版本一致，比任何外部文档都可靠。上面第 2、5、6 条都是从 `dist/index.d.ts` 和该包源码里读出来的，不是猜的。
