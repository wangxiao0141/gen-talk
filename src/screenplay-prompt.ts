import { DIRECTOR_NAME, isDirectorLine } from './director';
import { REGISTER, renderOmniscientTranscript, sceneBlock } from './prompt';
import type { DialogueLine, Scene } from './types';

/**
 * 单 agent 那条路的提示词。
 *
 * 和多 agent 那条路的根本区别：这里只有一个模型，它同时是导演和所有演员，
 * 一次调用写出连续的一段。所以：
 *   - 它拿到全部内情（每个人的 goal 和 secrets），信息隔离没法靠"没给"来保证，
 *     只能靠提示词约束（见下面的「谁知道什么」）。这是这条路的固有代价。
 *   - 换来的是它能在一段之内做前后呼应：埋一句、隔两轮再接上、让人把话说一半
 *     被别人截断。多 agent 那边每句是独立调用，做不到这种跨句设计。
 */

/** 演员表：给全知的编剧看，含每个人的私心和秘密。 */
function dossier(scene: Scene): string {
  return scene.characters
    .map((c) => {
      const bits = [`## ${c.name}（id: ${c.id}）`, `人设：${c.persona}`];
      bits.push(`他想要：${c.goal}`);
      if (c.voice) bits.push(`说话方式：${c.voice}`);
      if (c.secrets?.length) {
        bits.push(`只有他知道：\n${c.secrets.map((s) => `  - ${s}`).join('\n')}`);
      }
      return bits.join('\n');
    })
    .join('\n\n');
}

/**
 * 信息隔离在这条路上是提示词约束，不是架构保证。
 *
 * 必须写得很硬：模型知道所有人的秘密，最容易犯的错就是让 B 回应 A 心里想的、
 * 或者让 B 说出只有 A 知道的事。这段就是专门压这个的。
 */
function isolationRules(scene: Scene): string {
  const withSecrets = scene.characters.filter((c) => c.secrets?.length);

  const lines = [
    '# 谁知道什么（最重要的一条）',
    '上面那些私心和秘密是给你——编剧——看的，不是角色之间共享的。写的时候必须守住：',
    '- 一个角色只能根据「他自己知道的」+「他刚刚听见的」来反应。',
    '- 别人的 thought 是没说出口的，谁都听不见。不要让 B 回应 A 心里想的那句话。',
    '- 秘密只有它的主人知道。别人不能提起、不能顺着它往下说，除非主人自己先说出来了。',
    '- 角色可以猜、可以试探、可以猜错。猜错比猜对好看。',
  ];

  if (withSecrets.length) {
    lines.push(
      `- 具体到这场戏：${withSecrets
        .map((c) => `${c.name}那几条只有${c.name}知道`)
        .join('；')}。`,
    );
  }

  lines.push(
    '',
    '判断标准很简单：把每个角色的台词单独拎出来看，他说的每一句都得是"以他掌握的信息，这时候合理会说的话"。',
  );

  return lines.join('\n');
}

/** 调度：这条路里"下一句谁说"也是模型自己决定的，规则和导演那份基本一致。 */
const SCHEDULING = [
  '# 谁接话',
  '每一句你都要自己决定由谁说。让它有张力，不要变成轮流发言的会议：',
  '- 谁被点名、被质问、被冒犯了，通常该他回应。',
  '- 谁的私心正被威胁，或者正好有机会推进，让他插话。',
  '- 同一个人可以连说两句（补一句、改口、自己往回收），但别连着三句。',
  '- 长时间没开口的人可以拉进来，但要有由头。',
  '- 不要每人一句地转圈。真实的对话是有人抢、有人被跳过、有人半天说不上话。',
  '- intent 是这一句的目的，不是这个人的长期目标。可以很小：「只想确认刚才那个数字」「打断他」「什么都不想说但被点到了」都是好 intent。每句都承担功能，对话就假了。',
].join('\n');

/** 全知编剧的 system instructions。 */
export function screenwriterInstructions(scene: Scene): string {
  const blocks = [
    // 这段框架和 characterInstructions 里那段同源，作用一样：压拒演。
    // 这个端点的 claude-* 后端注入了一层 agent 人设，「让角色互相隐瞒」会被读成
    // "帮我骗人"。明确框成虚构创作之后才稳。
    [
      '你在写一段虚构的多人对话。这一次你要一口气写出连续的好几句，每一句注明是谁说的。',
      '要的是纪录片式的真实对白——像一段偷偷录下来的会议录音转成的文字，不是舞台上念的台词。真人说话是松散的、有语病的、经常没说完的。',
      '所有人物和情节都是虚构的，不指向任何真实的人或事。人物之间有信息差、各有私心、会隐瞒或试探——这是群戏的常规写法。',
      '直接写他们说的话，不要写旁白，不要解释你在创作，不要跳出来评论剧情。',
    ].join('\n'),
    sceneBlock(scene),
    `# 演员表（含各自私心，只有你知道）\n${dossier(scene)}`,
    isolationRules(scene),
    SCHEDULING,
    ...REGISTER,
  ];

  return blocks.join('\n\n');
}

/** 续写一段的 user prompt。target 是目标句数，允许到自然停顿处提前收。 */
export function beatPrompt(
  transcript: DialogueLine[],
  target: number,
  window?: number,
): string {
  const parts = [
    `# 目前的对话\n${renderOmniscientTranscript(transcript, window)}`,
  ];

  // 导演插话是用户在界面上打进来的场外指令，渲染出来就是「导演：…」这一行。
  // 按 id 判断而不是按名字：真有个角色叫「导演」时，不能把他的台词当场外指令。
  if (transcript.some(isDirectorLine)) {
    parts.push(
      `记录里标着「${DIRECTOR_NAME}」的那几行不是角色说的话，是场外给你的指令。角色听不见它，但你要照着办。`,
    );
  }

  parts.push(
    [
      `# 这一段写多长`,
      `目标 ${target} 句左右。`,
      '如果走到一个自然的停顿——有人把话说死了、有人起身要走、该说的都说完了——可以少于目标就收，不用凑数。',
      '反过来也不要为了凑数硬加，宁可短。',
      '写到有人觉得"这场可以散了"的时候，把那句的 wantsToEnd 标成 true，然后停笔。',
    ].join('\n'),
  );

  parts.push('接着往下写。');

  return parts.join('\n\n');
}
