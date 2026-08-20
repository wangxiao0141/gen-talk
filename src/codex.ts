import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { z } from 'zod';

import { coerceToJson } from './extract-json';
import { beatPrompt, screenwriterInstructions } from './screenplay-prompt';
import { beatSchema, type BeatLineOutput } from './schema';
import type { DialogueLine, Scene } from './types';
import type { CodexModelOption, CodexReasoningEffort } from './codex-types';

const CODEX_TIMEOUT_MS = 5 * 60_000;
const MAX_ERROR_CHARS = 12_000;
const CODEX_ENV_KEYS = [
  'PATH',
  'PATHEXT',
  'COMSPEC',
  'SYSTEMROOT',
  'WINDIR',
  'USERPROFILE',
  'HOMEDRIVE',
  'HOMEPATH',
  'HOME',
  'APPDATA',
  'LOCALAPPDATA',
  'CODEX_HOME',
  'TEMP',
  'TMP',
  'TMPDIR',
  'XDG_CONFIG_HOME',
  'XDG_DATA_HOME',
  'HTTPS_PROXY',
  'HTTP_PROXY',
  'NO_PROXY',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
  'LANG',
  'LC_ALL',
] as const;

export interface LocalCodexBeat {
  plan: string;
  lines: BeatLineOutput[];
}

export interface RunLocalCodexOptions {
  scene: Scene;
  transcript: DialogueLine[];
  target: number;
  historyWindow?: number;
  model?: string;
  effort?: CodexReasoningEffort;
  signal?: AbortSignal;
}

export interface LocalCodexResult extends LocalCodexBeat {
  model: string;
  effort: CodexReasoningEffort;
}

export interface LocalCodexRuntime {
  executable?: { command: string; prefix: string[] };
  models?: CodexModelOption[];
  onTemporaryDirectory?: (directory: string) => void;
}

const catalogSchema = z.object({
  models: z.array(
    z.object({
      slug: z.string(),
      display_name: z.string(),
      default_reasoning_level: z.string(),
      supported_reasoning_levels: z.array(z.object({ effort: z.string() })),
      priority: z.number(),
      visibility: z.string(),
    }),
  ),
});

const EFFORTS = new Set<CodexReasoningEffort>([
  'none',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'ultra',
]);

function isEffort(value: string): value is CodexReasoningEffort {
  return EFFORTS.has(value as CodexReasoningEffort);
}

export function parseCodexModelCatalog(raw: string): CodexModelOption[] {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error('无法读取本地 Codex 模型目录');
  }
  const parsed = catalogSchema.safeParse(json);
  if (!parsed.success) throw new Error('无法读取本地 Codex 模型目录');

  const visible = parsed.data.models
    .filter((model) => model.visibility === 'list')
    .sort((left, right) => left.priority - right.priority);

  const options = visible.flatMap((model) => {
    const efforts = model.supported_reasoning_levels.map((level) => level.effort).filter(isEffort);
    if (!isEffort(model.default_reasoning_level) || efforts.length === 0) return [];
    return [
      {
        id: model.slug,
        label: model.display_name,
        defaultEffort: model.default_reasoning_level,
        efforts,
        isDefault: false,
      },
    ];
  });
  return options.map((model, index) => ({ ...model, isDefault: index === 0 }));
}

let modelCatalog: CodexModelOption[] | undefined;

export function listLocalCodexModels(): CodexModelOption[] {
  if (modelCatalog) return modelCatalog;
  const executable = codexCommand();
  const result = spawnSync(
    /* turbopackIgnore: true */
    executable.command,
    [...executable.prefix, 'debug', 'models', '--bundled'],
    { encoding: 'utf8', env: codexEnvironment(), windowsHide: true },
  );
  if (result.status !== 0 || !result.stdout.trim()) {
    throw new Error('无法读取本地 Codex 模型目录；请确认 Codex CLI 可正常运行');
  }
  modelCatalog = parseCodexModelCatalog(result.stdout);
  if (modelCatalog.length === 0) throw new Error('本地 Codex 没有可选模型');
  return modelCatalog;
}

export function selectCodexModel(
  models: CodexModelOption[],
  modelId?: string,
  effort?: CodexReasoningEffort,
): { model: CodexModelOption; effort: CodexReasoningEffort } {
  const model = modelId
    ? models.find((candidate) => candidate.id === modelId)
    : models.find((candidate) => candidate.isDefault);
  if (!model) throw new Error(`本地 Codex 不支持模型 ${modelId ?? 'default'}`);

  const selectedEffort = effort ?? model.defaultEffort;
  if (!model.efforts.includes(selectedEffort)) {
    throw new Error(`${model.label} 不支持思考强度 ${selectedEffort}`);
  }
  return { model, effort: selectedEffort };
}

export function createCodexPrompt(options: RunLocalCodexOptions): string {
  return [
    screenwriterInstructions(options.scene),
    beatPrompt(options.transcript, options.target, options.historyWindow),
    [
      '# 本次运行约束',
      '不要调用任何工具，不要读取或修改文件，不要运行命令。',
      '最终只返回符合外部 JSON Schema 的对象，不要加 Markdown 围栏或解释。',
    ].join('\n'),
  ].join('\n\n');
}

export function parseCodexBeat(raw: string, scene: Scene): LocalCodexBeat {
  let json: unknown;
  try {
    json = JSON.parse(coerceToJson(raw));
  } catch {
    throw new Error('本地 Codex 没有返回合法 JSON');
  }

  const parsed = beatSchema(scene.characters).safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const at = issue?.path.length ? `（${issue.path.join('.')}）` : '';
    throw new Error(`本地 Codex 返回格式不符合台词约定${at}`);
  }

  return parsed.data;
}

export function toDialogueLines(
  beat: LocalCodexBeat,
  scene: Scene,
  baseIndex: number,
): DialogueLine[] {
  const speakers = new Map(scene.characters.map((character) => [character.id, character]));

  return beat.lines.map((line, offset) => {
    const speaker = speakers.get(line.speakerId);
    if (!speaker) throw new Error(`场上没有 id 为 ${line.speakerId} 的角色`);

    return {
      index: baseIndex + offset,
      speakerId: speaker.id,
      speakerName: speaker.name,
      text: line.text,
      thought: line.thought,
      emotion: line.emotion,
      action: line.action,
      addressedTo: line.addressedTo,
      wantsToEnd: line.wantsToEnd,
    };
  });
}

function locateWindowsCodexCommand(): string | undefined {
  const located = spawnSync('where.exe', ['codex.CMD'], {
    encoding: 'utf8',
    windowsHide: true,
  });

  return located.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
}

export function codexCommandForPlatform(
  platform: NodeJS.Platform,
  locateWindowsCommand: () => string | undefined = locateWindowsCodexCommand,
): { command: string; prefix: string[] } {
  if (platform !== 'win32') return { command: 'codex', prefix: [] };

  const command = locateWindowsCommand();
  if (!command) {
    throw new Error('找不到本地 Codex CLI；请先安装 Codex 并确认 codex 命令在 PATH 中');
  }

  return {
    command: 'cmd.exe',
    prefix: ['/d', '/s', '/c', command],
  };
}

function codexCommand(): { command: string; prefix: string[] } {
  return codexCommandForPlatform(process.platform);
}

export function codexEnvironment(
  source: Readonly<Record<string, string | undefined>> = process.env,
): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {
    NODE_ENV: source.NODE_ENV === 'development' ? 'development' : 'production',
  };
  for (const key of CODEX_ENV_KEYS) {
    const value = source[key];
    if (value !== undefined) environment[key] = value;
  }
  return environment;
}

export function createCodexArguments(options: {
  prefix: string[];
  schemaPath: string;
  outputPath: string;
  directory: string;
  model?: string;
  effort?: CodexReasoningEffort;
}): string[] {
  const args = [...options.prefix];
  if (options.model) args.push('-m', options.model);
  if (options.effort) {
    args.push('-c', `model_reasoning_effort=${JSON.stringify(options.effort)}`);
  }
  args.push(
    '--ask-for-approval',
    'never',
    '--sandbox',
    'read-only',
    'exec',
    '--ephemeral',
    '--ignore-user-config',
    '--ignore-rules',
    '--skip-git-repo-check',
    '--output-schema',
    options.schemaPath,
    '--output-last-message',
    options.outputPath,
    '-C',
    options.directory,
    '-',
  );
  return args;
}

function terminate(child: ChildProcess): void {
  if (!child.pid || child.exitCode !== null) return;

  if (process.platform === 'win32') {
    const killer = spawn('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    killer.unref();
    return;
  }

  child.kill('SIGTERM');
}

function conciseError(stderr: string, stdout: string): string {
  const text = `${stderr}\n${stdout}`.trim();
  const lines = text.split(/\r?\n/).filter(Boolean);
  return lines.at(-1)?.slice(0, 1_000) ?? '本地 Codex 执行失败';
}

export async function runLocalCodex(
  options: RunLocalCodexOptions,
  runtime: LocalCodexRuntime = {},
): Promise<LocalCodexResult> {
  if (options.signal?.aborted) throw new DOMException('已取消', 'AbortError');

  const directory = await mkdtemp(join(tmpdir(), 'gen-talk-codex-'));
  runtime.onTemporaryDirectory?.(directory);
  const schemaPath = join(directory, 'output-schema.json');
  const outputPath = join(directory, 'last-message.json');

  try {
    const schema = z.toJSONSchema(beatSchema(options.scene.characters));
    await writeFile(schemaPath, JSON.stringify(schema), 'utf8');

    const executable = runtime.executable ?? codexCommand();
    const selection = selectCodexModel(
      runtime.models ?? listLocalCodexModels(),
      options.model,
      options.effort,
    );
    const args = createCodexArguments({
      prefix: executable.prefix,
      schemaPath,
      outputPath,
      directory,
      model: options.model,
      effort: options.effort,
    });

    const child = spawn(
      /* turbopackIgnore: true */
      executable.command,
      args,
      {
        cwd: directory,
        env: codexEnvironment(),
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      },
    );

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout = (stdout + chunk.toString('utf8')).slice(-MAX_ERROR_CHARS);
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString('utf8')).slice(-MAX_ERROR_CHARS);
    });
    child.stdin?.on('error', () => undefined);

    const abort = () => terminate(child);
    options.signal?.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(() => {
      timedOut = true;
      terminate(child);
    }, CODEX_TIMEOUT_MS);

    child.stdin?.end(createCodexPrompt(options));

    const result = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
      (resolve, reject) => {
        child.once('error', reject);
        child.once('close', (code, signal) => resolve({ code, signal }));
      },
    ).finally(() => {
      clearTimeout(timeout);
      options.signal?.removeEventListener('abort', abort);
    });

    if (options.signal?.aborted) throw new DOMException('已取消', 'AbortError');
    if (timedOut) throw new Error('本地 Codex 超过 5 分钟仍未完成，已停止');
    if (result.code !== 0) throw new Error(conciseError(stderr, stdout));

    const output = await readFile(outputPath, 'utf8').catch(() => '');
    if (!output.trim()) throw new Error('本地 Codex 没有返回最终结果');
    return {
      ...parseCodexBeat(output, options.scene),
      model: selection.model.id,
      effort: selection.effort,
    };
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined);
  }
}
