import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {
  ENV,
  errorChain,
  isLilCaddieError,
  type ErrorCode,
} from '@lilcaddie/shared';
import {writeFixture} from '@lilcaddie/testing';

import {DEFAULT_POLICY} from '../loop/policy.js';
import {findProjectRoot} from './locate.js';
import {loadProject, openProject} from './project.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-project-'));
  vi.stubEnv(ENV.root, undefined);
  vi.stubEnv(ENV.db, undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: unknown): void => {
  writeFixture(root, relative, content);
};

const loop = (name: string) => ({name, phases: [{id: 'work'}]});

function failure(action: () => unknown): {code?: ErrorCode; message: string} {
  try {
    action();
  } catch (error) {
    return {
      code: isLilCaddieError(error) ? error.code : undefined,
      message: errorChain(error),
    };
  }
  return {message: ''};
}

describe('findProjectRoot', () => {
  it('finds the project from any directory inside it', () => {
    write('.lilcaddie/loops/a.json', loop('a'));
    const deep = path.join(root, 'packages', 'core', 'src');
    fs.mkdirSync(deep, {recursive: true});
    expect(findProjectRoot(deep)).toBe(root);
    expect(findProjectRoot(root)).toBe(root);
  });

  it('says how to create a project when there is none', () => {
    const result = failure(() => findProjectRoot(root));
    expect(result.code).toBe('E_NOT_INITIALIZED');
    expect(result.message).toMatch(/Create \.lilcaddie\/loops\/<name>\.json/);
  });

  it('LILCADDIE_ROOT names the root itself and is not searched above', () => {
    write('.lilcaddie/loops/a.json', loop('a'));
    const child = path.join(root, 'child');
    fs.mkdirSync(child);
    vi.stubEnv(ENV.root, root);
    expect(findProjectRoot(os.tmpdir())).toBe(root);
    vi.stubEnv(ENV.root, child);
    expect(failure(() => findProjectRoot(root)).code).toBe('E_NOT_INITIALIZED');
  });

  it('does not take the .lilcaddie in the home directory for a project', () => {
    write('.lilcaddie/keys/key.json', '{}');
    const repository = path.join(root, 'work', 'repository');
    fs.mkdirSync(repository, {recursive: true});
    vi.stubEnv(ENV.home, path.join(root, '.lilcaddie'));
    expect(failure(() => findProjectRoot(repository)).code).toBe(
      'E_NOT_INITIALIZED'
    );
    fs.mkdirSync(path.join(repository, '.lilcaddie'));
    expect(findProjectRoot(repository)).toBe(repository);
    vi.stubEnv(ENV.root, root);
    expect(findProjectRoot(repository)).toBe(root);
  });

  it('does not mistake a file named .lilcaddie for a project', () => {
    write('.lilcaddie', 'just a file');
    expect(failure(() => findProjectRoot(root)).code).toBe('E_NOT_INITIALIZED');
  });
});

describe('loadProject', () => {
  it('loads loops, routes, artifacts and policy from files', () => {
    write('.lilcaddie/loops/b.json', loop('bugfix'));
    write('.lilcaddie/loops/a.json', loop('triage'));
    write('.lilcaddie/orchestrator.json', {routes: [{id: 'go', to: 'triage'}]});
    write('.lilcaddie/artifacts/run-report.json', {
      output: 'docs/{{run.id}}.md',
      template: 'run-report.md',
    });
    write('.lilcaddie/artifacts/run-report.md', '# {{loop.name}}');
    write('.lilcaddie/config.json', {policy: {retry: 1}});

    const project = loadProject(root);
    expect([...project.loops.keys()].sort()).toEqual(['bugfix', 'triage']);
    expect(project.orchestrator?.routes.map(route => route.id)).toEqual(['go']);
    expect([...project.artifacts.keys()]).toEqual(['run-report']);
    expect(project.policy).toEqual({...DEFAULT_POLICY, retry: 1});
    expect(project.storeFile).toBe(
      path.join(root, '.lilcaddie', 'state', 'lilcaddie.db')
    );
  });

  it('an empty project is valid: no loops, no routes, default policy', () => {
    fs.mkdirSync(path.join(root, '.lilcaddie'));
    const project = loadProject(root);
    expect(project.loops.size).toBe(0);
    expect(project.orchestrator).toBeNull();
    expect(project.policy).toEqual(DEFAULT_POLICY);
  });

  it('ignores files that are not definitions', () => {
    write('.lilcaddie/loops/a.json', loop('a'));
    write('.lilcaddie/loops/README.md', '# notes');
    write('.lilcaddie/loops/a.json.bak', 'not json at all');
    expect([...loadProject(root).loops.keys()]).toEqual(['a']);
  });

  it('LILCADDIE_DB moves the store', () => {
    fs.mkdirSync(path.join(root, '.lilcaddie'));
    const elsewhere = path.join(root, 'elsewhere', 'state.db');
    vi.stubEnv(ENV.db, elsewhere);
    expect(loadProject(root).storeFile).toBe(elsewhere);
  });

  it.each([
    [
      'malformed JSON',
      () => {
        write('.lilcaddie/loops/bad.json', '{ "name": ');
      },
      /\.lilcaddie\/loops\/bad\.json: is not valid JSON/,
    ],
    [
      'an invalid loop',
      () => {
        write('.lilcaddie/loops/bad.json', {name: 'x', phases: []});
      },
      /\.lilcaddie\/loops\/bad\.json: the loop definition is invalid/,
    ],
    [
      'two files defining one loop',
      () => {
        write('.lilcaddie/loops/a.json', loop('same'));
        write('.lilcaddie/loops/b.json', loop('same'));
      },
      /loops\/b\.json: defines loop "same", which \.lilcaddie\/loops\/a\.json already defines/,
    ],
    [
      'a route to a loop that is not defined',
      () => {
        write('.lilcaddie/orchestrator.json', {
          routes: [{id: 'go', to: 'ghost'}],
        });
      },
      /orchestrator\.json: route "go" goes to unknown loop "ghost"/,
    ],
    [
      'an unknown policy key',
      () => {
        write('.lilcaddie/config.json', {policy: {retries: 3}});
      },
      /\.lilcaddie\/config\.json: is invalid/,
    ],
    [
      'an artifact whose template file is missing',
      () => {
        write('.lilcaddie/artifacts/r.json', {
          output: 'a.md',
          template: 'r.md',
        });
      },
      /artifacts\/r\.json: template "r\.md" cannot be read/,
    ],
    [
      'an artifact template outside the artifacts directory',
      () => {
        write('.lilcaddie/artifacts/r.json', {
          output: 'a.md',
          template: '../../secrets.txt',
        });
      },
      /is outside \.lilcaddie\/artifacts\//,
    ],
    [
      'an artifact whose body has a template error',
      () => {
        write('.lilcaddie/artifacts/r.json', {
          output: 'a.md',
          template: 'r.md',
        });
        write('.lilcaddie/artifacts/r.md', '{{#if x}}never closed');
      },
      /artifacts\/r\.json body: .* is never closed/,
    ],
  ])('refuses %s, naming the file', (_, arrange, expected) => {
    fs.mkdirSync(path.join(root, '.lilcaddie'), {recursive: true});
    arrange();
    const result = failure(() => loadProject(root));
    expect(result.code).toBe('E_INVALID_DEFINITION');
    expect(result.message).toMatch(expected);
  });
});

describe('openProject', () => {
  it('assembles a working engine on the project store', async () => {
    write('.lilcaddie/loops/a.json', loop('work'));
    const session = openProject(root, {actor: 'test'});
    try {
      session.engine.startRun('work');
      expect((await session.engine.advance()).outcome).toBe('completed');
      expect(fs.existsSync(session.project.storeFile)).toBe(true);
    } finally {
      session.close();
    }
  });

  it('does not create a store when the definitions are invalid', () => {
    write('.lilcaddie/loops/bad.json', {name: 'x', phases: []});
    expect(failure(() => openProject(root)).code).toBe('E_INVALID_DEFINITION');
    expect(fs.existsSync(path.join(root, '.lilcaddie', 'state'))).toBe(false);
  });

  it('releases the store when the engine cannot be assembled', () => {
    write('.lilcaddie/loops/a.json', {
      name: 'work',
      phases: [{id: 'do', artifacts: ['missing-template']}],
    });
    expect(failure(() => openProject(root)).code).toBe('E_INVALID_DEFINITION');
    expect(() => {
      fs.rmSync(path.join(root, '.lilcaddie', 'state'), {recursive: true});
    }).not.toThrow();
  });

  it('close can be called twice', () => {
    write('.lilcaddie/loops/a.json', loop('work'));
    const session = openProject(root);
    session.close();
    expect(() => {
      session.close();
    }).not.toThrow();
  });
});

describe('the guard mode setting', () => {
  it('is "enforce" where the settings name none', () => {
    // Arrange
    write('.lilcaddie/loops/a.json', loop('work'));

    // Act
    const project = loadProject(root);

    // Assert
    expect(project.guardMode).toBe('enforce');
  });

  it.each(['enforce', 'monitor'])('is "%s" where the settings say so', mode => {
    // Arrange
    write('.lilcaddie/config.json', {guard: {mode}});

    // Act
    const project = loadProject(root);

    // Assert
    expect(project.guardMode).toBe(mode);
  });

  it('is rejected where it is neither, naming the two values it accepts', () => {
    // Arrange
    write('.lilcaddie/config.json', {guard: {mode: 'off'}});

    // Act
    const refused = failure(() => loadProject(root));

    // Assert
    expect(refused.code).toBe('E_INVALID_DEFINITION');
    expect(refused.message).toContain('"enforce"');
    expect(refused.message).toContain('"monitor"');
  });
});

describe('the number of later runs a decision is shown to', () => {
  it('is 3 where the settings give none', () => {
    // Arrange
    write('.lilcaddie/loops/a.json', loop('work'));

    // Act
    const project = loadProject(root);

    // Assert
    expect(project.decisionRuns).toBe(3);
  });

  it.each([0, 1, 50, 'always'] as const)(
    'is %s where the settings say so',
    decisionRuns => {
      // Arrange
      write('.lilcaddie/config.json', {memory: {decisionRuns}});

      // Act
      const project = loadProject(root);

      // Assert
      expect(project.decisionRuns).toBe(decisionRuns);
    }
  );

  it.each([51, -1, 1.5, 'never', null])(
    'is rejected as %s, naming what is accepted',
    decisionRuns => {
      // Arrange
      write('.lilcaddie/config.json', {memory: {decisionRuns}});

      // Act
      const refused = failure(() => loadProject(root));

      // Assert
      expect(refused.code).toBe('E_INVALID_DEFINITION');
      expect(refused.message).toContain(
        'a whole number from 0 to 50, or "always"'
      );
    }
  );

  it('rejects a setting beside it that it does not know', () => {
    // Arrange
    write('.lilcaddie/config.json', {memory: {decisionDays: 30}});

    // Act
    const refused = failure(() => loadProject(root));

    // Assert
    expect(refused.code).toBe('E_INVALID_DEFINITION');
  });
});

describe('the statement of how a new checkout is prepared', () => {
  const commands = (count: number): string[] =>
    Array.from({length: count}, (_, i) => `echo ${i + 1}`);
  const files = (count: number): string[] =>
    Array.from({length: count}, (_, i) => `.env.${i + 1}`);

  it('is empty, with a limit of 15 minutes, where the settings give none', () => {
    // Arrange
    write('.lilcaddie/loops/a.json', loop('work'));

    // Act
    const project = loadProject(root);

    // Assert
    expect(project.preparation).toEqual({setup: [], copy: [], minutes: 15});
  });

  it('carries the commands, the files and the limit the settings give', () => {
    // Arrange
    write('.lilcaddie/config.json', {
      worktree: {setup: ['pnpm install'], copy: ['.env.local'], minutes: 20},
    });

    // Act
    const project = loadProject(root);

    // Assert
    expect(project.preparation).toEqual({
      setup: ['pnpm install'],
      copy: ['.env.local'],
      minutes: 20,
    });
  });

  it('is refused with a field it does not know, naming the field', () => {
    // Arrange
    write('.lilcaddie/config.json', {worktree: {setpu: ['pnpm install']}});

    // Act
    const refused = failure(() => loadProject(root));

    // Assert
    expect(refused.code).toBe('E_INVALID_DEFINITION');
    expect(refused.message).toContain('setpu');
  });

  it('is refused with commands given as one string, naming the field', () => {
    // Arrange
    write('.lilcaddie/config.json', {worktree: {setup: 'pnpm install'}});

    // Act
    const refused = failure(() => loadProject(root));

    // Assert
    expect(refused.code).toBe('E_INVALID_DEFINITION');
    expect(refused.message).toContain('setup');
  });

  it('takes exactly 10 commands', () => {
    // Arrange
    write('.lilcaddie/config.json', {worktree: {setup: commands(10)}});

    // Act
    const project = loadProject(root);

    // Assert
    expect(project.preparation.setup).toHaveLength(10);
  });

  it('is refused 11 commands, giving the limit', () => {
    // Arrange
    write('.lilcaddie/config.json', {worktree: {setup: commands(11)}});

    // Act
    const refused = failure(() => loadProject(root));

    // Assert
    expect(refused.code).toBe('E_INVALID_DEFINITION');
    expect(refused.message).toContain('at most 10 commands');
  });

  it('takes a command of exactly 1,000 characters', () => {
    // Arrange
    const command = `echo ${'x'.repeat(995)}`;
    write('.lilcaddie/config.json', {worktree: {setup: [command]}});

    // Act
    const project = loadProject(root);

    // Assert
    expect(project.preparation.setup).toEqual([command]);
  });

  it('is refused a command of 1,001 characters, giving the limit', () => {
    // Arrange
    write('.lilcaddie/config.json', {
      worktree: {setup: [`echo ${'x'.repeat(996)}`]},
    });

    // Act
    const refused = failure(() => loadProject(root));

    // Assert
    expect(refused.code).toBe('E_INVALID_DEFINITION');
    expect(refused.message).toContain('at most 1000 characters');
  });

  it('takes exactly 20 files to copy', () => {
    // Arrange
    write('.lilcaddie/config.json', {worktree: {copy: files(20)}});

    // Act
    const project = loadProject(root);

    // Assert
    expect(project.preparation.copy).toHaveLength(20);
  });

  it('is refused 21 files to copy, giving the limit', () => {
    // Arrange
    write('.lilcaddie/config.json', {worktree: {copy: files(21)}});

    // Act
    const refused = failure(() => loadProject(root));

    // Assert
    expect(refused.code).toBe('E_INVALID_DEFINITION');
    expect(refused.message).toContain('at most 20 files');
  });

  it.each(['../secrets.env', 'config/../../secrets.env', '/etc/passwd'])(
    'is refused the file %s, which is not inside the repository, naming it',
    file => {
      // Arrange
      write('.lilcaddie/config.json', {worktree: {copy: [file]}});

      // Act
      const refused = failure(() => loadProject(root));

      // Assert
      expect(refused.code).toBe('E_INVALID_DEFINITION');
      expect(refused.message).toContain(file);
    }
  );

  it.each([1, 60])('takes a limit of %s minutes', minutes => {
    // Arrange
    write('.lilcaddie/config.json', {worktree: {minutes}});

    // Act
    const project = loadProject(root);

    // Assert
    expect(project.preparation.minutes).toBe(minutes);
  });

  it.each([0, 61])(
    'is refused a limit of %s minutes, giving the range',
    minutes => {
      // Arrange
      write('.lilcaddie/config.json', {worktree: {minutes}});

      // Act
      const refused = failure(() => loadProject(root));

      // Assert
      expect(refused.code).toBe('E_INVALID_DEFINITION');
      expect(refused.message).toContain('from 1 to 60 minutes');
    }
  );
});
