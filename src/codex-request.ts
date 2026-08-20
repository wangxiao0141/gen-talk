import { z } from 'zod';

import { CODEX_REASONING_EFFORTS } from './codex-types';

export const MAX_CODEX_REQUEST_BYTES = 1_000_000;

export const shortTextSchema = z.string().max(4_000);
export const characterSchema = z
  .object({
    id: z.string().min(1).max(64),
    name: z.string().min(1).max(200),
    persona: z.string().max(20_000),
    goal: z.string().max(20_000),
    voice: shortTextSchema.optional(),
    secrets: z.array(shortTextSchema).max(30).optional(),
    publicProfile: z.string().max(20_000).optional(),
  })
  .strict();

export const sceneSchema = z
  .object({
    title: z.string().max(500).optional(),
    premise: z.string().max(50_000),
    setting: z.string().max(20_000).optional(),
    topic: z.string().max(10_000).optional(),
    characters: z.array(characterSchema).min(2).max(20),
  })
  .strict()
  .refine(
    (scene) =>
      new Set(scene.characters.map((character) => character.id)).size === scene.characters.length,
    { message: '角色 id 不能重复', path: ['characters'] },
  );

export const dialogueLineSchema = z
  .object({
    index: z.number().int().nonnegative(),
    speakerId: z.string().min(1).max(64),
    speakerName: z.string().min(1).max(200),
    text: z.string().max(50_000),
    thought: z.string().max(20_000).nullable(),
    emotion: z.string().max(1_000).nullable(),
    action: z.string().max(10_000).nullable(),
    addressedTo: z.array(z.string().max(64)).max(20),
    wantsToEnd: z.boolean(),
  })
  .strict();

export const codexRequestSchema = z
  .object({
    scene: sceneSchema,
    transcript: z.array(dialogueLineSchema).max(200),
    turns: z.number().int().min(1).max(30),
    historyWindow: z.number().int().min(1).max(200).optional(),
    codexModel: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[\w.-]+$/)
      .optional(),
    codexEffort: z.enum(CODEX_REASONING_EFFORTS).optional(),
  })
  .strict();

export type CodexRequest = z.infer<typeof codexRequestSchema>;

export function invalidRequestMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  const at = issue?.path.length ? `（${issue.path.join('.')}）` : '';
  return `请求参数不合法${at}`;
}

export function parseCodexRequest(input: unknown): CodexRequest {
  const parsed = codexRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(invalidRequestMessage(parsed.error));
  }
  return parsed.data;
}
