import type { DialogueLine } from '@/src/types';

export function printLineDetails(line: DialogueLine, intent?: string | null): void {
  const stageDirections: string[] = [];
  if (line.emotion) stageDirections.push(line.emotion);
  if (line.action) stageDirections.push(line.action);

  process.stdout.write('\n');
  if (stageDirections.length) {
    process.stdout.write(`  \x1b[90m（${stageDirections.join('，')}）\x1b[0m\n`);
  }
  if (line.thought) process.stdout.write(`  \x1b[90m心里：${line.thought}\x1b[0m\n`);
  if (intent) process.stdout.write(`  \x1b[90m意图：${intent}\x1b[0m\n`);
  process.stdout.write('\n');
}
