import type { DialogueLine } from './types';

/**
 * 导演插话：用户在界面上打进来的场外指令，混在 transcript 里跟台词共用一个数组。
 *
 * 为什么放在 src/ 而不是 lib/：提示词那层要认出这些行（`src/screenplay-prompt.ts`
 * 得告诉模型"标着导演的行是给你的指令，角色听不见"），而 src/ 不应该反向依赖 lib/。
 * `lib/protocol.ts` 从这里 re-export，对外的入口没变。
 */

/**
 * 导演插话在 transcript 里的 speakerId。
 *
 * 用一个不可能撞上真实角色 id 的值：Scene.characters 里的 id 是人写的，不会长这样。
 */
export const DIRECTOR_ID = '__director__';

/** 渲染成提示词时用的名字。角色把带这个名字的行当场外指令读。 */
export const DIRECTOR_NAME = '导演';

export function isDirectorLine(line: DialogueLine): boolean {
  return line.speakerId === DIRECTOR_ID;
}

/** 把一句导演插话包成 DialogueLine，好和角色台词共用一个数组。 */
export function directorLine(index: number, text: string): DialogueLine {
  return {
    index,
    speakerId: DIRECTOR_ID,
    speakerName: DIRECTOR_NAME,
    text,
    thought: null,
    emotion: null,
    action: null,
    addressedTo: [],
    wantsToEnd: false,
  };
}
