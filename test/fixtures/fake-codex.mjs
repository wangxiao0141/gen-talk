import { writeFileSync } from 'node:fs';

const outputFlag = process.argv.indexOf('--output-last-message');
if (outputFlag === -1 || !process.argv[outputFlag + 1]) process.exit(2);

for await (const _chunk of process.stdin) {
  // Consume the same stdin prompt as the real CLI.
}

writeFileSync(
  process.argv[outputFlag + 1],
  JSON.stringify({
    plan: 'fake plan',
    lines: [
      {
        speakerId: 'a',
        intent: 'fake intent',
        text: 'fake line',
        thought: null,
        emotion: null,
        action: null,
        addressedTo: [],
        wantsToEnd: false,
      },
    ],
  }),
  'utf8',
);
