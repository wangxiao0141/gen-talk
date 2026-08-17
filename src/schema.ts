import { z } from 'zod';
import type { Character } from './types';

/**
 * 一句台词里和"谁说的"无关的部分。lineSchema 和 beatLineSchema 共用，
 * 免得两条路的字段描述各自漂移。
 *
 * 全部用 .nullable() 而不是 .optional()：structured output 下模型必须给出
 * 每个 key，可空但不可缺。
 */
const contentFields = {
  text: z
    .string()
    .describe(
      '说出口的话。口语，可以很短（三五个字，甚至两个字），也可以长；可以不完整、可以改口、可以有语病。不要旁白，不要加引号',
    ),
  thought: z
    .string()
    .nullable()
    .describe('没说出口的心理活动，一两句就够，没有就 null'),
  emotion: z.string().nullable().describe('当下情绪，两三个字'),
  action: z
    .string()
    .nullable()
    .describe(
      '伴随的动作或神态。多数时候应该是 null——真人不是每句话都配一个明显动作',
    ),
  addressedTo: z
    .array(z.string())
    .describe('主要对谁说，用角色 id。对所有人就给空数组'),
};

/** 多 agent 那条路：一次调用产出一句，说话人由外面的调度决定，所以 schema 里没有。 */
export const lineSchema = z.object({
  ...contentFields,
  wantsToEnd: z.boolean().describe('你觉得这场对话到这里可以结束了'),
});

export type LineOutput = z.infer<typeof lineSchema>;

/** 导演的调度决定。speakerId 用 enum 锁死在在场角色里。 */
export function directorSchema(characters: Character[]) {
  const ids = characters.map((c) => c.id) as [string, ...string[]];
  return z.object({
    speakerId: z.enum(ids).describe('下一个说话的角色 id'),
    intent: z
      .string()
      .describe(
        '他这句话要达到什么目的，一句话，会作为提示给到该角色。可以很小很琐碎——「装没听见」「只想赶紧散会」「打断他」都算，不用每句都承担重要功能',
      ),
    reason: z.string().describe('为什么轮到他，给开发者看的调试信息'),
  });
}

/** 竞价模式下每个角色自己报的发言欲望。 */
export const bidSchema = z.object({
  urgency: z
    .number()
    .min(0)
    .max(10)
    .describe('你现在有多想说话，0 完全不想，10 必须马上说'),
  intent: z.string().describe('如果轮到你，你要达到什么目的'),
});

/**
 * 单 agent 那条路：一句台词，说话人是模型自己挑的，所以 speakerId 在 schema 里。
 *
 * 字段顺序是有意的，不能随便调。structured output 是顺着流出来的，
 * speakerId 和 intent 放在 text 前面，UI 才能在台词开始长之前就把说话人立出来
 * （见 screenplay.ts 的 emitProgress）。反过来的话得等整句写完才知道是谁说的。
 */
export function beatLineSchema(characters: Character[]) {
  const ids = characters.map((c) => c.id) as [string, ...string[]];
  return z.object({
    speakerId: z.enum(ids).describe('这句话是谁说的，用角色 id'),
    intent: z
      .string()
      .describe(
        '这句话要达到什么目的，一句话。可以很小很琐碎——「装没听见」「只想赶紧散会」「打断他」都算，不用每句都承担重要功能',
      ),
    ...contentFields,
    wantsToEnd: z
      .boolean()
      .describe('说这句话的人觉得这场对话到这里可以结束了'),
  });
}

export type BeatLineOutput = z.infer<ReturnType<typeof beatLineSchema>>;

/**
 * 一次调用产出的一整段连续台词。
 *
 * 外面套一层对象而不是直接给数组：这个端点上 claude-* 走的是
 * json_object + schema 进提示词（见 model.ts），顶层必须是对象。
 */
export function beatSchema(characters: Character[]) {
  return z.object({
    // 放在 lines 前面：它先流出来，UI 在第一句台词开始长之前就能显示这一段的安排。
    plan: z
      .string()
      .describe(
        '这一段整体打算怎么走，一句话。给开发者看的调试信息，不会给角色看',
      ),
    lines: z
      .array(beatLineSchema(characters))
      .describe('按时间顺序排的连续台词，一个元素是一个人说一次话'),
  });
}
