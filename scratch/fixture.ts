import type { DialogueLine } from '../src/types';

/**
 * 一段真实跑出来的 6 句对话，从 demo 输出里抄下来的。
 * 用来复现"长 transcript 下解析失败"，避免每次诊断都重新烧 6 次调用。
 */
export const transcript: DialogueLine[] = [
  {
    index: 0,
    speakerId: 'lin',
    speakerName: '林悦',
    text: '行，人都到了，咱们直接说正事——千分之三的漏单，这个事严重到什么程度，得先摆清楚。',
    thought: '先别提周一必上的事，让他们自己把问题说轻一点，我再往上线上引。',
    emotion: '急切',
    action: '手撑着桌子站起来，看向陈默和周然',
    addressedTo: [],
    wantsToEnd: false,
  },
  {
    index: 1,
    speakerId: 'chen',
    speakerName: '陈默',
    text: '千分之三，看着小。但我们现在单量，一天就是几十笔漏单。',
    thought: '先把数字砸实，别让她觉得这是个可以忽略的小概率。',
    emotion: '沉着',
    action: '手指敲了敲桌子上的报告',
    addressedTo: ['lin'],
    wantsToEnd: false,
  },
  {
    index: 2,
    speakerId: 'lin',
    speakerName: '林悦',
    text: '几十笔，我知道不算小，但陈默你先说实话——这个漏单的核算逻辑，是那种改起来要推翻重来的，还是能打个补丁先兜住？',
    thought: '别让他一上来就把话说死，先问出个技术上的口子，我才有往下推的空间。',
    emotion: '急切',
    action: '身体前倾，盯着陈默',
    addressedTo: ['chen'],
    wantsToEnd: false,
  },
  {
    index: 3,
    speakerId: 'chen',
    speakerName: '陈默',
    text: '补丁能挡一部分，但漏单发生在事务提交和回调之间那个窗口，补丁挡不住重复请求打过来的极端情况。',
    thought: '得让她明白这不是打个 if 判断就能解决的，核算链路本身有洞。',
    emotion: '沉着',
    action: '把报告往前推了推，手指点在其中一行',
    addressedTo: ['lin'],
    wantsToEnd: false,
  },
  {
    index: 4,
    speakerId: 'zhou',
    speakerName: '周然',
    text: '可能我插一句，不管最后是补丁还是重构，这个问题我这边想按流程正式记一条缺陷单，评级也得给清楚，不能只是咱们今晚口头说说就算了。',
    thought: '先把流程立住，不然等她们决定上线，这单子就没人认了，到时候出事我一个人扛。',
    emotion: '谨慎',
    action: '把自己带来的文件夹往前推了推，没有翻开',
    addressedTo: [],
    wantsToEnd: false,
  },
  {
    index: 5,
    speakerId: 'lin',
    speakerName: '林悦',
    text: '记，该记的都记。但周然你也给个话——按你们的口径，这个复现率在生产上会不会比千分之三更高？',
    thought: '她手上肯定还有别的数，得逼出来，不然我压不住陈默。',
    emotion: '紧绷',
    action: null,
    addressedTo: ['zhou'],
    wantsToEnd: false,
  },
];
