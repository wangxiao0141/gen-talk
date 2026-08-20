import type { Scene } from './types';

export interface GenerationRuntimeOptions {
  temperature?: number;
  historyWindow?: number;
  maxRetries?: number;
  parseAttempts?: number;
  onRetry?: (error: Error, attempt: number) => void;
}

export interface ResolvedGenerationRuntimeOptions {
  temperature: number;
  historyWindow: number | undefined;
  maxRetries: number;
  parseAttempts: number;
  onRetry: ((error: Error, attempt: number) => void) | undefined;
}

export function validateConversationScene(scene: Scene): void {
  if (scene.characters.length < 2) {
    throw new Error('至少需要两个角色才能对话');
  }
  const ids = new Set(scene.characters.map((character) => character.id));
  if (ids.size !== scene.characters.length) {
    throw new Error('角色 id 有重复');
  }
}

export function resolveGenerationRuntimeOptions(
  options: GenerationRuntimeOptions,
): ResolvedGenerationRuntimeOptions {
  return {
    temperature: options.temperature ?? 0.9,
    historyWindow: options.historyWindow,
    maxRetries: options.maxRetries ?? 4,
    parseAttempts: options.parseAttempts ?? 3,
    onRetry: options.onRetry,
  };
}
