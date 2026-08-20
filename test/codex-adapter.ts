import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  codexCommandForPlatform,
  codexEnvironment,
  createCodexArguments,
  createCodexPrompt,
  parseCodexModelCatalog,
  parseCodexBeat,
  runLocalCodex,
  selectCodexModel,
  toDialogueLines,
} from '@/src/codex';
import { DEFAULT_SETTINGS, toRunSettings } from '@/lib/settings';
import type { Scene } from '@/src/types';
import { parseCodexRequest } from '@/src/codex-request';
import { localCodexEnabled, POST as codexPost } from '@/app/api/codex/route';

const scene: Scene = {
  premise: '两个人要决定是否现在出发。',
  characters: [
    { id: 'a', name: '甲', persona: '谨慎', goal: '确认风险' },
    { id: 'b', name: '乙', persona: '果断', goal: '马上出发' },
  ],
};

const valid = JSON.stringify({
  plan: '先犹豫，再拍板',
  lines: [
    {
      speakerId: 'a',
      intent: '确认一次',
      text: '真现在走？',
      thought: null,
      emotion: '迟疑',
      action: null,
      addressedTo: ['b'],
      wantsToEnd: false,
    },
  ],
});

const beat = parseCodexBeat(valid, scene);
assert.equal(beat.lines.length, 1);
assert.equal(beat.lines[0]?.speakerId, 'a');

const lines = toDialogueLines(beat, scene, 4);
assert.equal(lines[0]?.index, 4);
assert.equal(lines[0]?.speakerName, '甲');
assert.equal(lines[0]?.text, '真现在走？');

assert.throws(() => parseCodexBeat(valid.replace('"a"', '"missing"'), scene), /不符合台词约定/);
assert.equal(localCodexEnabled('production'), false);
assert.equal(localCodexEnabled('development'), true);

const malformedResponse = await codexPost(
  new Request('http://127.0.0.1/api/codex', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      scene: { premise: 'x', characters: 'ab' },
      transcript: [],
      turns: 1,
    }),
  }),
);
assert.equal(malformedResponse.status, 400);

const oversizedResponse = await codexPost(
  new Request('http://127.0.0.1/api/codex', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'content-length': '1000001',
    },
    body: '{}',
  }),
);
assert.equal(oversizedResponse.status, 413);

assert.throws(() => parseCodexBeat('不是 JSON', scene), /没有返回合法 JSON/);
assert.throws(
  () => parseCodexBeat(JSON.stringify({ plan: '空', lines: [] }), scene),
  /不符合台词约定/,
);

const prompt = createCodexPrompt({ scene, transcript: [], target: 3 });
assert.match(prompt, /目标 3 句左右/);
assert.match(prompt, /不要调用任何工具/);

const catalog = parseCodexModelCatalog(
  JSON.stringify({
    models: [
      {
        slug: 'model-a',
        display_name: 'Model A',
        default_reasoning_level: 'low',
        supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }],
        priority: 1,
        visibility: 'list',
      },
      {
        slug: 'hidden',
        display_name: 'Hidden',
        default_reasoning_level: 'medium',
        supported_reasoning_levels: [{ effort: 'medium' }],
        priority: 0,
        visibility: 'hide',
      },
    ],
  }),
);
assert.deepEqual(
  catalog.map((model) => model.id),
  ['model-a'],
);
assert.equal(catalog[0]?.isDefault, true);
assert.deepEqual(selectCodexModel(catalog), {
  model: catalog[0],
  effort: 'low',
});
assert.equal(selectCodexModel(catalog, 'model-a', 'high').effort, 'high');
assert.throws(() => selectCodexModel(catalog, 'missing'), /不支持模型/);
assert.throws(() => selectCodexModel(catalog, 'model-a', 'medium'), /不支持思考强度/);

let temporaryDirectory = '';
const fakeResult = await runLocalCodex(
  { scene, transcript: [], target: 1 },
  {
    executable: {
      command: process.execPath,
      prefix: [fileURLToPath(new URL('./fixtures/fake-codex.mjs', import.meta.url))],
    },
    models: catalog,
    onTemporaryDirectory: (directory) => {
      temporaryDirectory = directory;
    },
  },
);
assert.equal(fakeResult.lines[0]?.text, 'fake line');
assert.equal(existsSync(temporaryDirectory), false);

const windowsCommand = codexCommandForPlatform('win32', () => 'C:\\tools\\codex.CMD');
assert.deepEqual(windowsCommand, {
  command: 'cmd.exe',
  prefix: ['/d', '/s', '/c', 'C:\\tools\\codex.CMD'],
});
assert.notEqual(windowsCommand.command.toLowerCase(), 'powershell.exe');

assert.deepEqual(codexCommandForPlatform('linux'), { command: 'codex', prefix: [] });

const safeEnv = codexEnvironment({
  PATH: 'bin',
  USERPROFILE: 'user',
  AI_API_KEY: 'secret',
  OPENAI_API_KEY: 'secret-too',
});
assert.equal(safeEnv.PATH, 'bin');
assert.equal(safeEnv.USERPROFILE, 'user');
assert.equal(safeEnv.AI_API_KEY, undefined);
assert.equal(safeEnv.OPENAI_API_KEY, undefined);

const defaultArgs = createCodexArguments({
  prefix: [],
  schemaPath: 'schema.json',
  outputPath: 'output.json',
  directory: 'tmp',
});
assert.equal(defaultArgs.includes('-m'), false);
assert.equal(defaultArgs.includes('-c'), false);
assert.equal(defaultArgs.includes('--ignore-user-config'), true);
assert.equal(defaultArgs.includes('--ignore-rules'), true);

const selectedArgs = createCodexArguments({
  prefix: [],
  schemaPath: 'schema.json',
  outputPath: 'output.json',
  directory: 'tmp',
  model: 'gpt-5.6-luna',
  effort: 'high',
});
assert.deepEqual(selectedArgs.slice(0, 4), [
  '-m',
  'gpt-5.6-luna',
  '-c',
  'model_reasoning_effort="high"',
]);

const validRequest = {
  scene,
  transcript: [],
  turns: 3,
};
assert.equal(parseCodexRequest(validRequest).turns, 3);
assert.throws(
  () => parseCodexRequest({ ...validRequest, scene: { ...scene, characters: 'ab' } }),
  /请求参数不合法/,
);
assert.throws(
  () => parseCodexRequest({ ...validRequest, scene: { ...scene, premise: 'x'.repeat(50_001) } }),
  /请求参数不合法/,
);

assert.equal(DEFAULT_SETTINGS.backend, 'api');

const local = toRunSettings({ ...DEFAULT_SETTINGS, backend: 'codex', mode: 'multi' });
assert.equal(local.backend, 'codex');
assert.equal(local.mode, 'single');
assert.equal(local.codexModel, undefined);
assert.equal(local.codexEffort, undefined);

const selectedLocal = toRunSettings({
  ...DEFAULT_SETTINGS,
  codexModel: 'gpt-5.6-luna',
  codexEffort: 'high',
});
assert.equal(selectedLocal.codexModel, 'gpt-5.6-luna');
assert.equal(selectedLocal.codexEffort, 'high');

const api = toRunSettings({ ...DEFAULT_SETTINGS, backend: 'api', mode: 'multi' });
assert.equal(api.backend, 'api');
assert.equal(api.mode, 'multi');

console.log('✓ Codex 模型目录、选择校验、输出 schema、角色映射和来源切换');
