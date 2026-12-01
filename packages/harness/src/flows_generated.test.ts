import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {expect, it} from 'vitest';

import {drift} from '../scripts/flows/generate.cjs';
import {allowLongTests} from '@lilcaddie/testing';

import {SHIPPED_PREFIX, earlierName} from './flows.js';

allowLongTests();

const GENERATION_TIMEOUT_MS = 120_000;

it(
  'the committed flows are exactly what the scripts generate',
  async () => {
    const result = await drift();
    expect(
      result.problems,
      'The flows are generated. Make the change in packages/harness/scripts/flows/, then run: pnpm --filter @lilcaddie/harness flows:generate'
    ).toEqual([]);
    expect(result.files).toBeGreaterThan(100);
  },
  GENERATION_TIMEOUT_MS
);

const FLOWS_DIR = fileURLToPath(new URL('../flows', import.meta.url));

function shipped(kind: 'skills' | 'commands'): string[] {
  return fs.readdirSync(FLOWS_DIR).flatMap(flow => {
    const folder = path.join(FLOWS_DIR, flow, kind);
    return fs.existsSync(folder)
      ? fs.readdirSync(folder).map(name => name.replace(/\.md$/, ''))
      : [];
  });
}

it('names every skill and command lilcaddie ships lilcaddie-<name>', () => {
  const skills = shipped('skills');
  const commands = shipped('commands');
  expect(skills.length).toBeGreaterThan(50);
  expect(commands.length).toBeGreaterThan(10);
  expect(
    [...skills, ...commands].filter(name => !name.startsWith(SHIPPED_PREFIX))
  ).toEqual([]);
  for (const flow of fs.readdirSync(FLOWS_DIR)) {
    const loops = path.join(FLOWS_DIR, flow, 'loops');
    if (!fs.existsSync(loops)) continue;
    for (const file of fs.readdirSync(loops)) {
      const text = fs.readFileSync(path.join(loops, file), 'utf8');
      for (const [, skill = ''] of text.matchAll(/"skill": "([^"]+)"/g)) {
        expect(skills, `${flow}/loops/${file}`).toContain(skill);
        expect(
          fs.readFileSync(
            path.join(FLOWS_DIR, flow, 'skills', skill, 'SKILL.md'),
            'utf8'
          )
        ).toContain(`name: ${skill}\n`);
      }
    }
  }
});

it('knows the name each shipped file had before the prefix', () => {
  expect(earlierName('skills/lilcaddie-feature-spec/SKILL.md')).toBe(
    'skills/feature-spec/SKILL.md'
  );
  expect(earlierName('commands/lilcaddie-feature.md')).toBe(
    'commands/feature.md'
  );
  expect(earlierName('commands/lilcaddie-next.md')).toBe(
    'commands/loop-next.md'
  );
  expect(earlierName('commands/lilcaddie-create.md')).toBe(
    'commands/loop-create.md'
  );
  expect(earlierName('commands/lilcaddie-help.md')).toBeNull();
  expect(earlierName('skills/lilcaddie-help/SKILL.md')).toBeNull();
  expect(earlierName('loops/feature.json')).toBeNull();
  expect(earlierName('skills/mine/SKILL.md')).toBeNull();
});
