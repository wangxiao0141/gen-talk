import { z } from 'zod';

import { DIRECTOR_ID } from './director';
import { dialogueLineSchema, invalidRequestMessage, sceneSchema } from './codex-request';
import { MAX_BEAT_LINES } from './limits';
import { MODELS } from './model-ids';

export const MAX_TALK_REQUEST_BYTES = 1_000_000;
export const MAX_TURNS_PER_REQUEST = 50;

const effortSchema = z.enum(['none', 'low', 'medium', 'high']);
const modelSchema = z.enum(MODELS);

const commonRequestFields = {
  scene: sceneSchema,
  transcript: z.array(dialogueLineSchema).max(200).default([]),
  turns: z.number().int().min(1).max(MAX_TURNS_PER_REQUEST),
  model: modelSchema.optional(),
  effort: effortSchema.optional(),
  temperature: z.number().min(0).max(2).optional(),
  historyWindow: z.number().int().min(1).max(200).optional(),
};

function validateReferences(
  request: {
    scene: z.infer<typeof sceneSchema>;
    transcript: z.infer<typeof dialogueLineSchema>[];
  },
  context: z.RefinementCtx,
): void {
  const ids = new Set(request.scene.characters.map((character) => character.id));
  request.transcript.forEach((line, lineIndex) => {
    if (line.speakerId !== DIRECTOR_ID && !ids.has(line.speakerId)) {
      context.addIssue({
        code: 'custom',
        message: '台词说话人不在当前场景中',
        path: ['transcript', lineIndex, 'speakerId'],
      });
    }
    line.addressedTo.forEach((id, addressedIndex) => {
      if (!ids.has(id)) {
        context.addIssue({
          code: 'custom',
          message: '台词对象不在当前场景中',
          path: ['transcript', lineIndex, 'addressedTo', addressedIndex],
        });
      }
    });
  });
}

export const talkRequestSchema = z
  .object({
    ...commonRequestFields,
    policy: z.enum(['round-robin', 'director', 'bidding']),
    directorModel: modelSchema.optional(),
    directorEffort: effortSchema.optional(),
    speakerId: z.string().min(1).max(64).optional(),
  })
  .strict()
  .superRefine((request, context) => {
    validateReferences(request, context);
    if (
      request.speakerId !== undefined &&
      !request.scene.characters.some((character) => character.id === request.speakerId)
    ) {
      context.addIssue({
        code: 'custom',
        message: '指定说话人不在当前场景中',
        path: ['speakerId'],
      });
    }
  });

export const screenplayRequestSchema = z
  .object({
    ...commonRequestFields,
    beatTarget: z.number().int().min(1).max(MAX_BEAT_LINES).optional(),
  })
  .strict()
  .superRefine(validateReferences);

export type TalkRequest = z.infer<typeof talkRequestSchema>;
export type ScreenplayRequest = z.infer<typeof screenplayRequestSchema>;

function parseRequest<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new Error(invalidRequestMessage(parsed.error));
  return parsed.data;
}

export function parseTalkRequest(input: unknown): TalkRequest {
  return parseRequest(talkRequestSchema, input);
}

export function parseScreenplayRequest(input: unknown): ScreenplayRequest {
  return parseRequest(screenplayRequestSchema, input);
}
