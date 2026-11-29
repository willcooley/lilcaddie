import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, errorChain, isLooprigError, type ErrorCode} from '@looprig/shared';
import {writeFixture} from '@looprig/testing';

import {DEFAULT_POLICY} from '../loop/policy.js';
import {findProjectRoot} from './locate.js';
import {loadProject, openProject} from './project.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-project-'));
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

/** Runs `action`, returning the error's code and full message. */
function failure(action: () => unknown): {code?: ErrorCode; message: string} {
  try {
    action();
  } catch (error) {
    return {
      code: isLooprigError(error) ? error.code : undefined,
      message: errorChain(error),
    };
  }
  return {message: ''};
}

describe('findProjectRoot', () => {
  it('finds the project from any directory inside it', () => {
    write('.looprig/loops/a.json', loop('a'));
    const deep = path.join(root, 'packages', 'core', 'src');
    fs.mkdirSync(deep, {recursive: true});
    expect(findProjectRoot(deep)).toBe(root);
    expect(findProjectRoot(root)).toBe(root);
  });

  it('says how to create a project when there is none', () => {
    const result = failure(() => findProjectRoot(root));
    expect(result.code).toBe('E_NOT_INITIALIZED');
    expect(result.message).toMatch(/Create \.looprig\/loops\/<name>\.json/);
  });

  it('LOOPRIG_ROOT names the root itself and is not searched above', () => {
    write('.looprig/loops/a.json', loop('a'));
    const child = path.join(root, 'child');
    fs.mkdirSync(child);
    vi.stubEnv(ENV.root, root);
    expect(findProjectRoot(os.tmpdir())).toBe(root);
    // The override points somewhere with no project: its parent has one,
    // but an explicit root must not silently become a different directory.
    vi.stubEnv(ENV.root, child);
    expect(failure(() => findProjectRoot(root)).code).toBe('E_NOT_INITIALIZED');
  });

  it('does not take the .looprig in the home directory for a project', () => {
    // Where a person's key and their own skills are kept, not a repository.
    write('.looprig/keys/key.json', '{}');
    const repository = path.join(root, 'work', 'repository');
    fs.mkdirSync(repository, {recursive: true});
    vi.stubEnv(ENV.home, path.join(root, '.looprig'));
    expect(failure(() => findProjectRoot(repository)).code).toBe(
      'E_NOT_INITIALIZED'
    );
    // A project below the home directory is still found.
    fs.mkdirSync(path.join(repository, '.looprig'));
    expect(findProjectRoot(repository)).toBe(repository);
    // And the home directory can be named as a root on purpose.
    vi.stubEnv(ENV.root, root);
    expect(findProjectRoot(repository)).toBe(root);
  });

  it('does not mistake a file named .looprig for a project', () => {
    write('.looprig', 'just a file');
    expect(failure(() => findProjectRoot(root)).code).toBe('E_NOT_INITIALIZED');
  });
});

describe('loadProject', () => {
  it('loads loops, routes, artifacts and policy from files', () => {
    write('.looprig/loops/b.json', loop('bugfix'));
    write('.looprig/loops/a.json', loop('triage'));
    write('.looprig/orchestrator.json', {routes: [{id: 'go', to: 'triage'}]});
    write('.looprig/artifacts/run-report.json', {
      output: 'docs/{{run.id}}.md',
      template: 'run-report.md',
    });
    write('.looprig/artifacts/run-report.md', '# {{loop.name}}');
    write('.looprig/config.json', {policy: {retry: 1}});

    const project = loadProject(root);
    expect([...project.loops.keys()].sort()).toEqual(['bugfix', 'triage']);
    expect(project.orchestrator?.routes.map(route => route.id)).toEqual(['go']);
    expect([...project.artifacts.keys()]).toEqual(['run-report']);
    // One key overridden; the rest keep their defaults.
    expect(project.policy).toEqual({...DEFAULT_POLICY, retry: 1});
    expect(project.storeFile).toBe(
      path.join(root, '.looprig', 'state', 'looprig.db')
    );
  });

  it('an empty project is valid: no loops, no routes, default policy', () => {
    fs.mkdirSync(path.join(root, '.looprig'));
    const project = loadProject(root);
    expect(project.loops.size).toBe(0);
    expect(project.orchestrator).toBeNull();
    expect(project.policy).toEqual(DEFAULT_POLICY);
  });

  it('ignores files that are not definitions', () => {
    write('.looprig/loops/a.json', loop('a'));
    write('.looprig/loops/README.md', '# notes');
    write('.looprig/loops/a.json.bak', 'not json at all');
    expect([...loadProject(root).loops.keys()]).toEqual(['a']);
  });

  it('LOOPRIG_DB moves the store', () => {
    fs.mkdirSync(path.join(root, '.looprig'));
    const elsewhere = path.join(root, 'elsewhere', 'state.db');
    vi.stubEnv(ENV.db, elsewhere);
    expect(loadProject(root).storeFile).toBe(elsewhere);
  });

  it.each([
    [
      'malformed JSON',
      () => {
        write('.looprig/loops/bad.json', '{ "name": ');
      },
      /\.looprig\/loops\/bad\.json: is not valid JSON/,
    ],
    [
      'an invalid loop',
      () => {
        write('.looprig/loops/bad.json', {name: 'x', phases: []});
      },
      /\.looprig\/loops\/bad\.json: the loop definition is invalid/,
    ],
    [
      'two files defining one loop',
      () => {
        write('.looprig/loops/a.json', loop('same'));
        write('.looprig/loops/b.json', loop('same'));
      },
      /loops\/b\.json: defines loop "same", which \.looprig\/loops\/a\.json already defines/,
    ],
    [
      'a route to a loop that is not defined',
      () => {
        write('.looprig/orchestrator.json', {
          routes: [{id: 'go', to: 'ghost'}],
        });
      },
      /orchestrator\.json: route "go" goes to unknown loop "ghost"/,
    ],
    [
      'an unknown policy key',
      () => {
        write('.looprig/config.json', {policy: {retries: 3}});
      },
      /\.looprig\/config\.json: is invalid/,
    ],
    [
      'an artifact whose template file is missing',
      () => {
        write('.looprig/artifacts/r.json', {output: 'a.md', template: 'r.md'});
      },
      /artifacts\/r\.json: template "r\.md" cannot be read/,
    ],
    [
      'an artifact template outside the artifacts directory',
      () => {
        write('.looprig/artifacts/r.json', {
          output: 'a.md',
          template: '../../secrets.txt',
        });
      },
      /is outside \.looprig\/artifacts\//,
    ],
    [
      'an artifact whose body has a template error',
      () => {
        write('.looprig/artifacts/r.json', {output: 'a.md', template: 'r.md'});
        write('.looprig/artifacts/r.md', '{{#if x}}never closed');
      },
      /artifacts\/r\.json body: .* is never closed/,
    ],
  ])('refuses %s, naming the file', (_, arrange, expected) => {
    fs.mkdirSync(path.join(root, '.looprig'), {recursive: true});
    arrange();
    const result = failure(() => loadProject(root));
    expect(result.code).toBe('E_INVALID_DEFINITION');
    expect(result.message).toMatch(expected);
  });
});

describe('openProject', () => {
  it('assembles a working engine on the project store', async () => {
    write('.looprig/loops/a.json', loop('work'));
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
    write('.looprig/loops/bad.json', {name: 'x', phases: []});
    expect(failure(() => openProject(root)).code).toBe('E_INVALID_DEFINITION');
    expect(fs.existsSync(path.join(root, '.looprig', 'state'))).toBe(false);
  });

  it('releases the store when the engine cannot be assembled', () => {
    // Valid files, but a phase names an artifact with no template: the store
    // is already open when the engine refuses. It must be closed again, or
    // on Windows the directory could not be removed afterwards.
    write('.looprig/loops/a.json', {
      name: 'work',
      phases: [{id: 'do', artifacts: ['missing-template']}],
    });
    expect(failure(() => openProject(root)).code).toBe('E_INVALID_DEFINITION');
    expect(() => {
      fs.rmSync(path.join(root, '.looprig', 'state'), {recursive: true});
    }).not.toThrow();
  });

  it('close can be called twice', () => {
    write('.looprig/loops/a.json', loop('work'));
    const session = openProject(root);
    session.close();
    expect(() => {
      session.close();
    }).not.toThrow();
  });
});
