import type {
  DialogueLine,
  Effort,
  ModelId,
  Scene,
  TurnPolicy,
} from '@/src/types';
import type { TurnMeta } from '@/src/engine';
import type { BeatLineMeta } from '@/src/screenplay';

/**
 * 导演插话的表示。实现搬到了 `src/director.ts`——提示词那层也要认这些行，
 * 而 src/ 不该反向依赖 lib/。这里 re-export，对外入口没变。
 */
export {
  DIRECTOR_ID,
  DIRECTOR_NAME,
  directorLine,
  isDirectorLine,
} from '@/src/director';

/**
 * 两条产出路径。
 *
 * - `multi`：多 agent。一次调用一句，导演/竞价负责调度。信息隔离是架构保证的。
 * - `single`：单 agent。一次调用一整段，模型自己兼任导演和所有演员。
 *   调用次数大幅下降、能做跨句呼应，代价是信息隔离降级成提示词约束。
 *
 * 两条路产出同一种 DialogueLine、同一套事件，所以界面上可以随时切换，
 * 已经生成的台词照常接着用。
 */
export type TalkMode = 'multi' | 'single';

/**
 * 一句台词的调度信息。两条路的形状对齐，UI 不用分叉。
 * multi 那边是 TurnMeta，single 那边是 BeatLineMeta。
 */
export type LineSchedule = TurnMeta | BeatLineMeta;

/** 两条路都要的参数。 */
interface CommonRequest {
  scene: Scene;
  /** 已有台词，含导演插话。服务端据此恢复对话，自己不存状态。 */
  transcript: DialogueLine[];
  /** 这次最多生成几句。 */
  turns: number;
  model?: ModelId;
  effort?: Effort;
  temperature?: number;
  historyWindow?: number;
}

/** POST /api/talk 的请求体。 */
export interface TalkRequest extends CommonRequest {
  policy: TurnPolicy;
  directorModel?: ModelId;
  directorEffort?: Effort;
  /** 指定第一句由谁说，跳过调度。后续几句仍然正常调度。 */
  speakerId?: string;
}

/**
 * POST /api/screenplay 的请求体。
 *
 * 没有 policy 和 director*：调度是模型在同一次调用里自己做的，没有单独的导演。
 * 也没有 speakerId：指定说话人属于逐句控制，那是 multi 那条路的能力。
 */
export interface ScreenplayRequest extends CommonRequest {
  /** 一次调用产出几句，默认 6，上限见 src/screenplay.ts 的 MAX_BEAT_LINES。 */
  beatTarget?: number;
}

/**
 * NDJSON 流里的一条事件。两条路共用，客户端不用分支。
 *
 * 一句台词的事件序列是：line-start → line-delta × N → line。
 * line-start 在说话人已经定下、台词还没开始生成时就发，客户端据此立占位，
 * 所以用户看到的等待落在"名字出现之前"，而不是整句话憋完才蹦出来。
 * 最后那条 line 带的是 schema 校验过的完整对象（含 thought/emotion/action），
 * 客户端用它替换掉逐字拼出来的占位。
 *
 * single 那条路多一条 beat：一整段收尾时报一次，带模型自己写的这段安排。
 */
export type TalkEvent =
  | {
      type: 'line-start';
      index: number;
      speakerId: string;
      speakerName: string;
      meta: LineSchedule;
    }
  | { type: 'line-delta'; index: number; delta: string }
  | { type: 'line'; line: DialogueLine; meta: LineSchedule }
  /**
   * 这个 index 的占位不会有台词了，客户端应该把它撤掉。
   *
   * 为什么需要：line-start 是在台词还没写完时就发的，此时还不知道这一句最终
   * 能不能通过校验。single 那条路一次调用写好几句，中间某句要是 speakerId 填错，
   * 那一句和它后面已经立了占位的句子都不会有 line 事件——不撤的话，界面上会永久
   * 留着一条转圈的半截台词。
   */
  | { type: 'line-drop'; index: number }
  | { type: 'beat'; plan: string | null; produced: number; target: number }
  | { type: 'done'; reason: 'complete' | 'wants-end' | 'aborted' }
  | { type: 'error'; message: string };
