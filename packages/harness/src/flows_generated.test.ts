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

function shippedIn(flow: string, kind: 'skills' | 'commands'): string[] {
  const folder = path.join(FLOWS_DIR, flow, kind);
  return fs.existsSync(folder) ? fs.readdirSync(folder) : [];
}

function shipped(kind: 'skills' | 'commands'): string[] {
  return fs
    .readdirSync(FLOWS_DIR)
    .flatMap(flow =>
      shippedIn(flow, kind).map(name => name.replace(/\.md$/, ''))
    );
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

const MAX_SKILL_NAME_CHARS = 64;
const MAX_SKILL_DESCRIPTION_CHARS = 1024;
const PLAIN_YAML_SCALAR_ENDS = /: | #/;

/** The lines between the `---` marks that open a shipped file, as key and raw value. */
function frontmatter(file: string): Array<readonly [string, string]> {
  const text = fs.readFileSync(file, 'utf8');
  const end = text.indexOf('\n---\n', 4);
  expect(text.startsWith('---\n') && end > 0, file).toBe(true);
  return text
    .slice(4, end)
    .split('\n')
    .map(line => {
      const colon = line.indexOf(': ');
      expect(colon, `${file}: ${line}`).toBeGreaterThan(0);
      return [line.slice(0, colon), line.slice(colon + 2)] as const;
    });
}

function unquoted(value: string): string {
  const quote = value[0] ?? '';
  return (quote === "'" || quote === '"') && value.endsWith(quote)
    ? value.slice(1, -1)
    : value;
}

it('writes every shipped skill and command with frontmatter any YAML reader takes the same way', () => {
  const files = fs.readdirSync(FLOWS_DIR).flatMap(flow => [
    ...shippedIn(flow, 'skills').map(skill => ({
      file: path.join(FLOWS_DIR, flow, 'skills', skill, 'SKILL.md'),
      skill,
    })),
    ...shippedIn(flow, 'commands').map(command => ({
      file: path.join(FLOWS_DIR, flow, 'commands', command),
      skill: null,
    })),
  ]);
  expect(files.length).toBeGreaterThan(100);
  for (const {file, skill} of files) {
    const fields = new Map(frontmatter(file));
    for (const [key, value] of fields) {
      expect(
        value === unquoted(value) && PLAIN_YAML_SCALAR_ENDS.test(value),
        `${file}: ${key} holds ": " or " #" and is not in quotes`
      ).toBe(false);
    }
    const description = unquoted(fields.get('description') ?? '');
    expect(description, file).not.toBe('');
    expect(description.length, file).toBeLessThanOrEqual(
      MAX_SKILL_DESCRIPTION_CHARS
    );
    if (skill === null) continue;
    expect(fields.get('name'), file).toBe(skill);
    expect(skill.length, file).toBeLessThanOrEqual(MAX_SKILL_NAME_CHARS);
  }
});
