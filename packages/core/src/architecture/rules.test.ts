import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {writeFixture} from '@lilcaddie/testing';

import {findRulesFiles, parseRules, readRules} from './rules.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-rules-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

describe('the rules in a file', () => {
  it('are read from headings that begin with an id, each with its line', () => {
    // Arrange
    const text = [
      '# Standards',
      '',
      '### D1 — Parse outside data',
      '',
      'Never cast it.',
      '',
      '_Enforced by: **lint** (`[D1]`); **review**._',
      '',
      '### N2 — Say what happened',
      '',
      '_Enforced by: **review**._',
    ].join('\n');

    // Act
    const rules = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rules).toEqual([
      {
        id: 'D1',
        title: 'Parse outside data',
        file: 'docs/STANDARDS.md',
        line: 3,
        enforcedBy: ['lint'],
        restates: [],
      },
      {
        id: 'N2',
        title: 'Say what happened',
        file: 'docs/STANDARDS.md',
        line: 9,
        enforcedBy: [],
        restates: [],
      },
    ]);
  });

  it('are read from list items that begin with an id in bold', () => {
    // Arrange
    const text = '- **R-1** Call `status` first,\n  in every session.\n';

    // Act
    const rules = parseRules('conventions.md', text);

    // Assert
    expect(rules).toMatchObject([
      {
        id: 'R-1',
        title: 'Call `status` first, in every session.',
        line: 1,
      },
    ]);
  });

  it('are read from plain list items that require something, with the rules they restate', () => {
    // Arrange
    const text = [
      '# Agents',
      '',
      '1. **Never switch off a check.** Fix the code. (N1, R-5)',
      '- You must ask before you publish.',
      '- The parser lives in `src/parse.ts`.',
    ].join('\n');

    // Act
    const rules = parseRules('AGENTS.md', text);

    // Assert
    expect(rules.map(rule => [rule.id, rule.line, rule.restates])).toEqual([
      ['AGENTS.md#never-switch-off-a-check', 3, ['N1', 'R-5']],
      ['AGENTS.md#you-must-ask-before-you-publish', 4, []],
    ]);
  });

  it('are not read from examples in a code block', () => {
    // Arrange
    const text = '```md\n- You must not see this.\n### X1 — Nor this\n```\n';

    // Act
    const rules = parseRules('AGENTS.md', text);

    // Assert
    expect(rules).toEqual([]);
  });

  it('name the typecheck where the compiler enforces them', () => {
    // Arrange
    const text =
      '### G1 — Named exports\n\n_Enforced by: **tsc**, **lint**._\n';

    // Act
    const [rule] = parseRules('docs/STANDARDS.md', text);

    // Assert
    expect(rule?.enforcedBy).toEqual(['lint', 'typecheck']);
  });

  it('are none in an empty file', () => {
    // Arrange
    const text = '';

    // Act
    const rules = parseRules('AGENTS.md', text);

    // Assert
    expect(rules).toEqual([]);
  });

  it('are all read, however many there are', () => {
    // Arrange
    const text = Array.from(
      {length: 1_200},
      (_, index) => `- **R-${index + 1}** Rule ${index + 1}.`
    ).join('\n');

    // Act
    const rules = parseRules('conventions.md', text);

    // Assert
    expect(rules).toHaveLength(1_200);
  });
});

describe('the rules files of a project', () => {
  it('are the agent instruction files with the standards documents they name', () => {
    // Arrange
    writeFixture(
      root,
      'AGENTS.md',
      'Read `docs/ENGINEERING.md` and [the changes](docs/CHANGELOG.md).'
    );
    writeFixture(root, 'docs/ENGINEERING.md', '### D1 — Parse\n');
    writeFixture(root, 'docs/CHANGELOG.md', '- You must not read this.\n');

    // Act
    const found = findRulesFiles(root);

    // Assert
    expect(found.files).toEqual(['AGENTS.md', 'docs/ENGINEERING.md']);
    expect(found.unread).toEqual([]);
  });

  it('are none in a project without one, which says what was looked for', () => {
    // Arrange
    writeFixture(root, 'README.md', 'You must not take this for a rule.');

    // Act
    const found = findRulesFiles(root);

    // Assert
    expect(found.files).toEqual([]);
    expect(found.lookedFor).toEqual([
      'AGENTS.md',
      'CLAUDE.md',
      'GEMINI.md',
      '.github/copilot-instructions.md',
      'CONTRIBUTING.md',
    ]);
  });

  it('that cannot be read are named with the reason, and the others are still read', () => {
    // Arrange
    writeFixture(root, 'AGENTS.md', '- You must ask first.\n');
    fs.mkdirSync(path.join(root, 'CLAUDE.md'));

    // Act
    const read = readRules(root);

    // Assert
    expect(read.rules).toHaveLength(1);
    expect(read.unread).toHaveLength(1);
    expect(read.unread[0]?.file).toBe('CLAUDE.md');
    expect(read.unread[0]?.problem).toMatch(/not a file/);
  });

  it('larger than 512 KB are named as not read', () => {
    // Arrange
    writeFixture(root, 'AGENTS.md', 'a'.repeat(512 * 1024 + 1));

    // Act
    const read = readRules(root);

    // Assert
    expect(read.unread.map(one => one.file)).toEqual(['AGENTS.md']);
    expect(read.unread[0]?.problem).toContain('512 KB');
  });

  it('outside the project are not followed', () => {
    // Arrange
    const project = path.join(root, 'project');
    writeFixture(root, 'ENGINEERING.md', '### D1 — Not ours\n');
    writeFixture(project, 'AGENTS.md', 'Read `../ENGINEERING.md`.');

    // Act
    const read = readRules(project);

    // Assert
    expect(read.files).toEqual(['AGENTS.md']);
    expect(read.rules).toEqual([]);
  });
});
