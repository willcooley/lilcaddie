import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {clearLilCaddieEnv, writeFixture} from '@lilcaddie/testing';

import {loadProject} from './project.js';
import {readDefinitions} from './trust.js';
import {whatWouldRun} from './would_run.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-would-run-'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

describe('what a person is shown before agreeing to run the definitions', () => {
  it('lists each command that prepares a new checkout', () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {setup: ['pnpm install --frozen-lockfile', 'pnpm build']},
    });

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toContain(
      '.lilcaddie/config.json: runs `pnpm install --frozen-lockfile` in each new checkout lilcaddie makes'
    );
    expect(lines).toContain(
      '.lilcaddie/config.json: runs `pnpm build` in each new checkout lilcaddie makes'
    );
  });

  it('lists each file copied into a new checkout', () => {
    // Arrange
    writeFixture(root, '.lilcaddie/config.json', {
      worktree: {copy: ['.env.local', 'config/local.json']},
    });

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toContain(
      '.lilcaddie/config.json: copies .env.local from this checkout into each new checkout lilcaddie makes'
    );
    expect(lines).toContain(
      '.lilcaddie/config.json: copies config/local.json from this checkout into each new checkout lilcaddie makes'
    );
  });

  it('lists the commands of its rule packs, which a standards gate runs once approved', () => {
    // Arrange
    writeFixture(root, '.lilcaddie/standards/bindings/web.json', {
      framework: 'web',
      adapter: {command: 'node adapter.mjs', files: ['adapter.mjs']},
      concepts: {
        'route-guard': {
          means: 'A route is guarded.',
          check: {type: 'command', run: 'sh guard.sh {{target}}'},
          samples: {
            good: [{path: 'a.ts', content: 'a'}],
            bad: [{path: 'b.ts', content: 'b'}],
          },
        },
      },
    });
    writeFixture(root, 'adapter.mjs', '');

    // Act
    const lines = whatWouldRun(loadProject(root), readDefinitions(root));

    // Assert
    expect(lines).toEqual([
      '.lilcaddie/standards/bindings/web.json: runs `node adapter.mjs` in a standards gate, once a person approves the file',
      '.lilcaddie/standards/bindings/web.json: runs `sh guard.sh {{target}}` in a standards gate, once a person approves the file',
    ]);
  });
});
