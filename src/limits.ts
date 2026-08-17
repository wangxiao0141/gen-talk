/**
 * 单 agent 那条路的数值上限。这个文件必须保持零 import、零副作用。
 *
 * 为什么不放在 screenplay.ts：那边的模块体会 import ./model，而 model.ts 会构造
 * provider 并读 process.env。面板（浏览器侧）要用这两个数当滑块范围，一次值导入
 * 就会把整条 AI SDK 链打进客户端 chunk。同 model-ids.ts 的处理。
 */

/**
 * 一次调用最多产出多少句。
 *
 * 不是提示词里的软目标，是硬切。给得越大，单次响应的 JSON 越长，被截断的概率
 * 越高——截断时后半段全丢（前半段靠增量解析能保住，见 screenplay.ts 的 salvage）。
 * 12 是留出余量的保守值；要更长的一段就多调几次，run() 会自动接上。
 */
export const MAX_BEAT_LINES = 12;

/** 一次调用的默认目标句数。 */
export const DEFAULT_BEAT_TARGET = 6;
