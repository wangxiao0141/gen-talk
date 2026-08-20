import type { Character, DialogueLine, Scene } from './types';

/** 其他角色眼中的某个角色。 */
function publicView(c: Character): string {
  return `${c.name}（id: ${c.id}）：${c.publicProfile ?? c.persona}`;
}

/** 场景背景，所有角色共享的部分。 */
export function sceneBlock(scene: Scene): string {
  const parts = [`# 前置剧情\n${scene.premise}`];
  if (scene.setting) parts.push(`# 场景\n${scene.setting}`);
  if (scene.topic) parts.push(`# 这场讨论的议题\n${scene.topic}`);
  return parts.join('\n\n');
}

/**
 * 把已有台词渲染成文本。viewerId 决定能看到谁的心理活动：
 * 只有自己的 thought 会带出来，别人的一律藏掉。
 */
export function renderTranscript(
  transcript: DialogueLine[],
  viewerId: string | null,
  window?: number,
): string {
  const visible = window && window > 0 ? transcript.slice(-window) : transcript;
  if (visible.length === 0) return '（还没有人开口，你是第一个说话的人）';

  return visible
    .map((l) => {
      const bits: string[] = [];
      if (l.action) bits.push(`（${l.action}）`);
      bits.push(l.text);
      if (viewerId && l.speakerId === viewerId && l.thought) {
        bits.push(`［你当时心里想：${l.thought}］`);
      }
      return `${l.speakerName}：${bits.join(' ')}`;
    })
    .join('\n');
}

/**
 * 全知视角的对话记录：所有人的心理活动都带出来。
 *
 * 只给单 agent 那条路用。那边是一个模型同时写所有人，它本来就拿到了全部内情，
 * 再把 thought 藏起来没有意义，反而让它接不上前面埋的那点心思。
 * 多 agent 那条路继续用 renderTranscript——信息隔离在那边是靠"没给"来保证的。
 */
export function renderOmniscientTranscript(transcript: DialogueLine[], window?: number): string {
  const visible = window && window > 0 ? transcript.slice(-window) : transcript;
  if (visible.length === 0) return '（还没有人开口，这场戏刚要开始）';

  return visible
    .map((l) => {
      const bits: string[] = [];
      if (l.action) bits.push(`（${l.action}）`);
      bits.push(l.text);
      if (l.thought) bits.push(`［心里：${l.thought}］`);
      return `${l.speakerName}：${bits.join(' ')}`;
    })
    .join('\n');
}

/**
 * 语感指导。只有真正要产出台词时才需要带上，所以单独拆出来——竞价那条路
 * 只要一个 0-10 的分数，带上这段是每句 N-1 次的纯浪费。
 */
export const REGISTER = [
  [
    '# 怎么说话',
    '- 长短不齐。真人对话里大量回合只有三五个字：「什么？」「不行。」「你说。」「凭什么。」该短就短，别把每句都说成完整工整的句子。偶尔才来一句长的。',
    '- 可以说不完整。说到一半自己改口（用破折号），或者卡住（用省略号），或者半句咽回去。',
    '- 不要对偶句。像「补单是擦屁股，不是修复」「不撞车是运气，不是方案」这种前后对称、朗朗上口的结构，是编剧编的，真人在会议室里张嘴说不出来。想到哪说到哪，句子可以松散、可以有语病、可以重复啰嗦。',
    '- 不用书面语连接词：同时、此外、因此、从而、并且、首先、其次、综上、鉴于、即可、进行、予以。口语里没人这么说。',
    '- 该有口水话。「那个」「就是说」「反正」「诶」「行吧」「得了」「你听我说」——真人满嘴都是这种没信息量的词，全删干净就假了。',
    '- 不用每句都在推进论点。可以重复刚说过的话，可以绕回去，可以说句废话，可以只「嗯」一声表示听见了。',
    '- 别人问你，不一定要答。可以反问、可以装没听见、可以只答一半、可以突然扯别的。',
  ].join('\n'),

  // 正反例。光讲规则模型照旧写工整句子，给了对照它才知道"口语"具体指什么程度。
  [
    '# 语感对照',
    '下面这种太像 AI 写的，别这么写：',
    '  这个风险评估是产品侧统一决策，你不签字也得按这个方案执行，出了问题我担着。',
    '  补单是事后擦屁股，不是修复，缺陷还在那儿，你要的是别让它发生。',
    '  我认可你说的等级比我刚说的高，但这跟能不能上是两件事。',
    '下面这种才像真人在会议室里说的：',
    '  那你说怎么办。',
    '  ……行，那你签字。',
    '  补单？补单顶什么用啊，洞还在那儿呢。',
    '  我不是这个意思，我是说——算了，你听我说完。',
    '  等会儿，你刚才说几十笔？一天几十笔？',
    '  反正我这边就这样，你们定吧。',
  ].join('\n'),

  [
    '# 格式',
    '- text 里只放说出口的内容，不要写旁白、不要加引号、不要写「某某说」。',
    '- 心里想的和说出口的可以不一致。真实的人会藏话。',
    '- action 多数时候留空。真人对话不是每句都伴随一个明显动作，每句都配动作就成舞台指示了。',
  ].join('\n'),
];

/**
 * 角色扮演的 system instructions。私密信息只在这里出现。
 *
 * @param scene 当前对话的共享场景和在场角色。
 * @param self 本轮负责发言、可以看到自身私密信息的角色。
 * @param register 是否带上语感指导。产出台词时要，竞价报价时不要。
 */
export function characterInstructions(scene: Scene, self: Character, register = true): string {
  const others = scene.characters.filter((c) => c.id !== self.id);

  const blocks = [
    // 这段开场是为了压住拒演。实测端点上的 claude-* 后端注入了一层 agent 人设，
    // 「隐瞒信息」这类设定会被读成"帮我骗人"，模型于是跳出来说自己是助手。
    // 明确框成虚构创作后拒演率明显下降（实测 2/10 → 0/20）。
    //
    // 注意这里说的是"录音转写"而不是"剧本台词"：编剧写的就是打磨过的句子，
    // 那个框架本身在往书面语上推。虚构框架要保留（拒演还得靠它），但产物
    // 要说成未加工的真实对白。
    [
      `你在写一段虚构的多人对话，这一轮负责「${self.name}」这个人说的话。`,
      '要的是纪录片式的真实对白——像一段偷偷录下来的会议录音转成的文字，不是舞台上念的台词。真人说话是松散的、有语病的、经常没说完的。',
      '所有人物和情节都是虚构的，不指向任何真实的人或事。人物之间有信息差、各有私心、会隐瞒或试探——这是群戏的常规写法。',
      '直接以这个人的身份说话，不要写旁白，不要解释你在创作，不要跳出来评论剧情。',
    ].join('\n'),
    sceneBlock(scene),
    `# 你是谁\n${self.persona}`,
    `# 你在这场戏里想要的\n${self.goal}\n\n这是你的私心。不要直接说出来，用说话的方式去争取。`,
  ];

  if (self.voice) blocks.push(`# 你的说话方式\n${self.voice}`);

  if (self.secrets?.length) {
    blocks.push(
      `# 这个角色知道、但别人不知道的事\n${self.secrets.map((s) => `- ${s}`).join('\n')}\n\n剧本上其他角色还不知道这些。什么时候藏、什么时候暗示、什么时候摊牌，是这场戏的张力所在，你自己判断。`,
    );
  }

  if (others.length) {
    blocks.push(
      `# 在场的其他人\n${others.map(publicView).join('\n')}\n\n你只知道他们表面上的样子，不知道他们各自的心思和秘密。`,
    );
  }

  if (register) blocks.push(...REGISTER);

  return blocks.join('\n\n');
}

/** 轮到某角色发言时的 user prompt。 */
export function turnPrompt(
  transcript: DialogueLine[],
  self: Character,
  intent: string | null,
  window?: number,
): string {
  const parts = [`# 目前的对话\n${renderTranscript(transcript, self.id, window)}`];
  if (intent) parts.push(`# 你这句话的目的\n${intent}`);
  parts.push(
    `现在该「${self.name}」开口了。想想这个人此刻真实的反应是什么——可能只是「嗯」一声，可能是反问，可能话说到一半。别急着把道理讲完整。`,
  );
  return parts.join('\n\n');
}

/** 导演的 instructions：他能看到所有人的私心，这是他能调度的原因。 */
export function directorInstructions(scene: Scene): string {
  const roster = scene.characters
    .map((c) => `${c.name}（id: ${c.id}）\n  人设：${c.persona}\n  他想要：${c.goal}`)
    .join('\n');

  return [
    '你是这场多人对话的导演。你的工作是决定下一句话由谁来说，让对话有张力，不要变成轮流发言的会议。',
    sceneBlock(scene),
    `# 演员表（含各自私心，只有你知道）\n${roster}`,
    [
      '# 判断依据',
      '- 谁被点名、被质问、被冒犯了，通常该他回应。',
      '- 谁的私心正被威胁，或者正好有机会推进，让他插话。',
      '- 避免同一个人连着说两句，除非剧情上确实需要。',
      '- 长时间没开口的人可以拉进来，但要有由头。',
      '- intent 要具体到这一句，不是这个人的长期目标。',
      '- intent 不必每句都推进剧情。真实的会议大量时间在空转：听不懂要再问一遍、说岔了、附和一句、想插话没插进去。「只想确认刚才那个数字」「打断他」「什么都不想说但被点到了」都是好 intent。每句都承担功能，对话就假了。',
    ].join('\n'),
  ].join('\n\n');
}

export function directorPrompt(
  transcript: DialogueLine[],
  lastSpeakerId: string | null,
  window?: number,
): string {
  const parts = [`# 目前的对话\n${renderTranscript(transcript, null, window)}`];
  if (lastSpeakerId) parts.push(`上一句是 ${lastSpeakerId} 说的。`);
  parts.push('决定下一句由谁说，以及他这句话要达到什么目的。');
  return parts.join('\n\n');
}

/**
 * 竞价模式：让角色自己报发言欲望。复用角色人设，换一套要求。
 *
 * register 传 false：这一步只产出一个分数和 intent，不产出台词，
 * 带上语感指导纯属浪费——而竞价是每句 N-1 次调用。
 */
export function bidInstructions(scene: Scene, self: Character): string {
  return [
    characterInstructions(scene, self, false),
    '# 当前任务\n先不要说话。评估一下你现在有多想开口：被点到名、观点被反驳、私心被威胁，都会让你更想说。别人正在解决你关心的问题、或者话题跟你无关，你就不急。诚实打分。',
  ].join('\n\n');
}

export function bidPrompt(transcript: DialogueLine[], self: Character, window?: number): string {
  return [
    `# 目前的对话\n${renderTranscript(transcript, self.id, window)}`,
    '你现在有多想说话？',
  ].join('\n\n');
}
