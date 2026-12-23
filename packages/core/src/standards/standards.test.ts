import * as fs from 'node:fs';
import * as http from 'node:http';
import type {AddressInfo} from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {EXAMPLE_BINDINGS} from '@lilcaddie/standards';

import {backstop} from './backstop.js';
import {trialPasses, tryBinding} from './bindings.js';
import {
  judgeCases,
  judgeControl,
  readAnswers,
  runCases,
  shortfalls,
  type CheckRuntime,
} from './checks.js';
import {judgeGrep, memoryFiles} from './grep.js';
import {
  bundledLibrary,
  catalogueFromAsvsExport,
  checkLibrary,
  libraryMarkdown,
} from './library.js';
import type {Signoff} from './record.js';
import {resolveObligations, securityLevelOf, signalsHold} from './resolve.js';
import {
  bindingSchema,
  profileSchema,
  type Binding,
  type Control,
  type Profile,
} from './schema.js';
import {readTags} from './spec.js';

const library = bundledLibrary();

function profile(input: Record<string, unknown>): Profile {
  return profileSchema.parse(input);
}

function signoff(
  fields: Partial<Signoff> & Pick<Signoff, 'kind' | 'subject'>
): Signoff {
  return {
    id: 's_test00001',
    hash: null,
    runId: null,
    reason: 'A person decided this for the test.',
    by: 'cli:ada',
    createdAt: '2026-01-10T12:00:00.000Z',
    ...fields,
  };
}

function resolve(
  capabilities: readonly string[],
  options: {
    readonly patterns?: readonly string[];
    readonly profile?: Profile | null;
    readonly signoffs?: readonly Signoff[];
  } = {}
) {
  return resolveObligations({
    library,
    tags: {capabilities, patterns: options.patterns ?? []},
    profile: options.profile ?? null,
    packs: [],
    signoffs: options.signoffs ?? [],
    runId: null,
  });
}

const ids = (result: ReturnType<typeof resolve>): string[] =>
  result.manifest.obligations.map(one => one.control.id);

function control(id: string): Control {
  const found = library.library.controls.find(one => one.id === id);
  if (found === undefined) throw new Error(`no control ${id}`);
  return found;
}

describe('the library lilcaddie ships', () => {
  it('passes its own checks: every name resolves, every security rule cites an ASVS requirement at its level', () => {
    // Act
    const problems = checkLibrary(library.library);

    // Assert
    expect(problems).toEqual([]);
  });

  it('hashes the same each time it is read', () => {
    expect(bundledLibrary().hash).toBe(library.hash);
    expect(library.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('sends passwords as long as their notes say', () => {
    // Arrange
    const cases = library.library.controls.flatMap(one =>
      one.checks.flatMap(check => (check.type === 'cases' ? check.cases : []))
    );

    // Act
    const noted = cases.flatMap(one => {
      const length = /^(\d+) characters$/.exec(one.note ?? '')?.[1];
      const password = one.input['password'];
      return length === undefined || typeof password !== 'string'
        ? []
        : [{note: Number(length), sent: password.length}];
    });

    // Assert
    expect(noted.map(one => one.note)).toContain(64);
    expect(noted.map(one => one.sent)).toEqual(noted.map(one => one.note));
  });

  it('refuses a citation the catalogue does not have, as after ASVS renumbers', () => {
    // Arrange
    const catalogue = library.library.catalogues['asvs-5.0.0'];
    if (catalogue === undefined) throw new Error('no ASVS catalogue');
    const renumbered = {
      'asvs-5.0.0': {
        ...catalogue,
        requirements: catalogue.requirements.filter(one => one.id !== '6.2.1'),
      },
    };

    // Act
    const problems = checkLibrary(library.library, renumbered);

    // Assert
    expect(problems.join('\n')).toContain(
      '6.2.1, which the catalogue does not have'
    );
  });

  it('is rendered as Markdown for people, from the JSON', () => {
    const markdown = libraryMarkdown(library.library);
    expect(markdown).toContain('`auth.password.min-length`');
    expect(markdown).toContain('ASVS 5.0.0 6.2.1');
    expect(markdown).toContain('**Problem.**');
  });
});

describe('a catalogue from OWASP’s export of ASVS', () => {
  it('keeps each requirement’s id and level and each chapter’s name', () => {
    // Arrange
    const raw = {
      ShortName: 'ASVS',
      Version: '5.0.0',
      Requirements: [
        {
          Shortcode: 'V6',
          Name: 'Authentication',
          Items: [
            {
              Shortcode: 'V6.2',
              Items: [
                {Shortcode: 'V6.2.1', L: '1'},
                {Shortcode: 'V6.2.9', L: '2'},
              ],
            },
          ],
        },
      ],
    };

    // Act
    const catalogue = catalogueFromAsvsExport(raw, 'test');

    // Assert
    expect(catalogue.requirements).toEqual([
      {id: '6.2.1', level: 1},
      {id: '6.2.9', level: 2},
    ]);
    expect(catalogue.chapters).toEqual([{id: 'V6', name: 'Authentication'}]);
    expect(catalogue.complete).toBe(true);
  });

  it('refuses a file of another shape', () => {
    expect(() => catalogueFromAsvsExport({Version: '5'}, 'test')).toThrow(
      /not OWASP’s JSON export/
    );
  });
});

describe('the Capabilities section of a specification', () => {
  it('reads one tag to a bullet, with words after it ignored, and patterns', () => {
    // Arrange
    const spec = [
      '# Sign-in',
      '',
      '## Capabilities',
      '',
      '- handles-passwords: people set and change a password',
      '- `has-sessions`',
      '- pattern: api-gateway',
      '',
      '## Acceptance criteria',
      '',
      '- serves-http is not read from here',
    ].join('\n');

    // Act
    const read = readTags(spec);

    // Assert
    expect(read).toEqual({
      ok: true,
      tags: {
        capabilities: ['handles-passwords', 'has-sessions'],
        patterns: ['api-gateway'],
      },
    });
  });

  it('takes "none" to mean nothing applies', () => {
    expect(readTags('## Capabilities\n\n- none\n')).toEqual({
      ok: true,
      tags: {capabilities: [], patterns: []},
    });
  });

  it('fails when the section is missing, empty, or holds a bullet that is not a tag', () => {
    expect(readTags('# Spec\n').ok).toBe(false);
    expect(readTags('## Capabilities\n\nSome words.\n').ok).toBe(false);
    expect(readTags('## Capabilities\n\n- Handles Passwords\n').ok).toBe(false);
    expect(readTags('## Capabilities\n\n- none\n- has-sessions\n').ok).toBe(
      false
    );
  });
});

describe('resolving obligations', () => {
  it('holds a project with no profile to ASVS level 2', () => {
    // Act
    const result = resolve(['handles-passwords']);

    // Assert
    expect(result.problems).toEqual([]);
    expect(result.manifest.level).toBe(2);
    expect(ids(result)).toContain('auth.password.min-length');
    expect(ids(result)).toContain('auth.password.breached-refused');
    expect(ids(result)).not.toContain('auth.password.single-factor-length');
  });

  it('raises the level to 3 for a project holding money, health or identity data', () => {
    const result = resolve(['handles-passwords'], {
      profile: profile({profile: 'public', sensitive: ['money']}),
    });
    expect(result.manifest.level).toBe(3);
    expect(ids(result)).toContain('auth.password.single-factor-length');
  });

  it('holds the level at 2 when the profile lowers it and no person signed that', () => {
    // Act
    const result = resolve(['handles-passwords'], {
      profile: profile({profile: 'internal', securityLevel: 1}),
    });

    // Assert
    expect(result.manifest.level).toBe(2);
    expect(result.problems.join('\n')).toContain(
      'lilcaddie standards lower --level 1'
    );
  });

  it('lowers the level when a person signed it, and says who', () => {
    const level = securityLevelOf(
      profile({profile: 'internal', securityLevel: 1}),
      [signoff({kind: 'lower-level', subject: '1', by: 'cli:ada'})]
    );
    expect(level.level).toBe(1);
    expect(level.basis).toContain('cli:ada');
    expect(level.problem).toBeNull();
  });

  it('applies a pack only when its capability is tagged, and the secrets pack always', () => {
    const result = resolve([]);
    expect(ids(result)).toContain('secrets.not-in-source');
    expect(ids(result)).not.toContain('auth.password.min-length');
  });

  it('refuses a tag that is not a capability', () => {
    expect(resolve(['handles-passwordz']).problems.join('\n')).toContain(
      '"handles-passwordz", which is not a capability'
    );
  });

  it('lists a rule a person set aside instead of dropping it silently', () => {
    // Act
    const result = resolve(['handles-passwords'], {
      signoffs: [
        signoff({
          kind: 'not-applicable',
          subject: 'auth.password.paste-allowed',
          reason: 'There is no form: passwords come from an identity provider.',
        }),
      ],
    });

    // Assert
    expect(ids(result)).not.toContain('auth.password.paste-allowed');
    expect(result.manifest.notApplicable).toEqual([
      {
        control: 'auth.password.paste-allowed',
        signoff: 's_test00001',
        reason: 'There is no form: passwords come from an identity provider.',
      },
    ]);
  });

  it('gives the same hash for the same input, and another when the tags change', () => {
    expect(resolve(['has-sessions']).manifest.hash).toBe(
      resolve(['has-sessions']).manifest.hash
    );
    expect(resolve(['has-sessions']).manifest.hash).not.toBe(
      resolve(['handles-passwords']).manifest.hash
    );
  });

  it('refuses a pattern the project’s signals do not bear out, as building more than it needs', () => {
    const result = resolve([], {
      patterns: ['api-gateway'],
      profile: profile({profile: 'internal', signals: {services: 1}}),
    });
    expect(result.problems.join('\n')).toContain(
      'building more than the project needs'
    );
    expect(result.manifest.patterns).not.toContain('api-gateway');
  });

  it('takes a pattern the signals bear out, the patterns it leads to, and the automatic ones', () => {
    // Act
    const result = resolve([], {
      patterns: ['api-gateway'],
      profile: profile({profile: 'internal', signals: {services: 3}}),
    });

    // Assert
    expect(result.problems).toEqual([]);
    expect(result.manifest.patterns).toEqual(
      expect.arrayContaining([
        'api-gateway',
        'circuit-breaker',
        'config-from-environment',
        'health-check-api',
      ])
    );
    expect(ids(result)).toContain('arch.auth-at-edge');
  });

  it('includes no automatic pattern when the profile gives no signals', () => {
    expect(resolve([]).manifest.patterns).toEqual([]);
    expect(signalsHold({services: {min: 1}}, undefined)).toBe(false);
  });
});

describe('grep checks', () => {
  const files = memoryFiles([
    {path: 'src/a.ts', content: 'const key = process.env.KEY;\n'},
    {path: 'src/b.ts', content: 'export const b = 1;\n'},
  ]);
  const grep = {
    type: 'grep' as const,
    paths: ['src/**'],
    flags: '',
    absent: false,
    every: false,
  };

  it('pass when the pattern is found, and name where', () => {
    const verdict = judgeGrep({...grep, pattern: 'process\\.env'}, files, {});
    expect(verdict.status).toBe('pass');
    expect(verdict.detail).toContain('src/a.ts:1');
  });

  it('fail an "every" check for each file without it', () => {
    const verdict = judgeGrep(
      {...grep, pattern: 'export', every: true},
      files,
      {}
    );
    expect(verdict.status).toBe('fail');
    expect(verdict.detail).toContain('src/a.ts');
  });

  it('fail an "absent" check where the pattern appears', () => {
    const verdict = judgeGrep(
      {...grep, pattern: 'KEY', absent: true},
      files,
      {}
    );
    expect(verdict.status).toBe('fail');
  });

  it('fail an "absent" check where the pattern appears far along a long line', () => {
    // Arrange
    const long = memoryFiles([
      {path: 'src/a.ts', content: `${'x'.repeat(12_000)} KEY`},
    ]);

    // Act
    const verdict = judgeGrep(
      {...grep, pattern: 'KEY', absent: true},
      long,
      {}
    );

    // Assert
    expect(verdict.status).toBe('fail');
    expect(verdict.detail).toContain('src/a.ts:1');
  });

  it('fail when no file matches, rather than pass on nothing', () => {
    const verdict = judgeGrep(
      {...grep, paths: ['lib/**'], pattern: 'x'},
      files,
      {}
    );
    expect(verdict.status).toBe('fail');
  });
});

describe('the backstop', () => {
  it('names a capability the code shows that the specification did not tag', () => {
    // Arrange
    const files = memoryFiles([
      {
        path: 'src/login.ts',
        content:
          'const ok = await bcrypt.compare(password, user.passwordHash);\n',
      },
      {path: 'src/login.test.ts', content: 'bcrypt.compare(password)\n'},
    ]);

    // Act
    const result = backstop({
      capabilities: library.library.capabilities,
      tagged: new Set(['serves-http']),
      files,
      sets: Object.values(library.library.fileSets),
      changed: null,
    });

    // Assert
    expect(result.untagged.map(one => one.capability)).toContain(
      'handles-passwords'
    );
    expect(result.untagged.flatMap(one => one.seen).join('\n')).not.toContain(
      'login.test.ts'
    );
  });

  it('says nothing about a capability that is tagged', () => {
    const files = memoryFiles([
      {path: 'src/login.ts', content: 'bcrypt.compare(password, hash)\n'},
    ]);
    const result = backstop({
      capabilities: library.library.capabilities,
      tagged: new Set(['handles-passwords']),
      files,
      sets: [{paths: ['src/**'], exclude: []}],
      changed: ['src/login.ts'],
    });
    expect(result.untagged.map(one => one.capability)).not.toContain(
      'handles-passwords'
    );
    expect(result.scope).toBe('changes');
  });

  it('sees a sign far along a long line', () => {
    // Arrange
    const files = memoryFiles([
      {
        path: 'src/login.ts',
        content: `${'x'.repeat(12_000)} bcrypt.compare(a)`,
      },
    ]);

    // Act
    const result = backstop({
      capabilities: library.library.capabilities,
      tagged: new Set(),
      files,
      sets: [{paths: ['src/**'], exclude: []}],
      changed: null,
    });

    // Assert
    expect(result.untagged.map(one => one.capability)).toEqual([
      'handles-passwords',
    ]);
  });

  it('names a file it could not read, and does not count it as looked through', () => {
    // Arrange
    const files = {list: () => ['src/huge.ts'], read: () => null};

    // Act
    const result = backstop({
      capabilities: library.library.capabilities,
      tagged: new Set(),
      files,
      sets: [{paths: ['src/**'], exclude: []}],
      changed: ['src/huge.ts'],
    });

    // Assert
    expect(result.unread).toEqual(['src/huge.ts']);
    expect(result.scanned).toBe(0);
  });
});

describe('the example bindings', () => {
  it.each(Object.entries(EXAMPLE_BINDINGS))(
    '%s is valid and each check tells its good samples from its bad ones',
    async (_name, raw) => {
      // Arrange
      const binding = bindingSchema.parse(raw);

      // Act
      const trial = await tryBinding(library.library, binding, {});

      // Assert
      expect(trial.problems).toEqual([]);
      expect(trial.concepts.filter(one => one.problems.length > 0)).toEqual([]);
      expect(trialPasses(trial, true)).toBe(true);
    }
  );

  it('refuses a binding whose check cannot tell its samples apart', async () => {
    // Arrange
    const binding = bindingSchema.parse({
      framework: 'loose',
      concepts: {
        'health-endpoint': {
          means: 'anything at all',
          check: {type: 'grep', paths: ['**/*.ts'], pattern: '.'},
          samples: {
            good: [{path: 'src/health.ts', content: 'app.get("/health")'}],
            bad: [{path: 'src/other.ts', content: 'export const a = 1;'}],
          },
        },
      },
    });

    // Act
    const trial = await tryBinding(library.library, binding, {});

    // Assert
    expect(trialPasses(trial, true)).toBe(false);
    expect(trial.concepts[0]?.problems.join(' ')).toContain(
      'does not fail the bad sample'
    );
  });

  it('does not run a command check before a person approved it', async () => {
    // Arrange
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-trial-'));
    const commands: string[] = [];
    const binding = bindingSchema.parse({
      framework: 'shell',
      concepts: {
        layering: {
          means: 'a dependency rule',
          check: {type: 'command', run: 'depcruise src'},
          samples: {
            good: [{path: 'a.ts', content: ''}],
            bad: [{path: 'b.ts', content: ''}],
          },
        },
      },
    });

    // Act
    const unapproved = await tryBinding(library.library, binding, {});
    const approved = await tryBinding(library.library, binding, {
      runtime: {
        root,
        exec: command => {
          commands.push(command);
          return Promise.resolve({code: 0, timedOut: false, output: ''});
        },
      },
    });
    fs.rmSync(root, {recursive: true, force: true});

    // Assert
    expect(unapproved.concepts[0]?.untried).toBe(true);
    expect(trialPasses(unapproved, true)).toBe(true);
    expect(trialPasses(unapproved, false)).toBe(false);
    expect(commands).toEqual(['depcruise src', 'depcruise src']);
    expect(approved.concepts[0]?.problems.join(' ')).toContain(
      'does not fail the bad sample'
    );
  });
});

describe('cases sent to the adapter', () => {
  const minLength = control('auth.password.min-length');

  function runtimeWithout(binding: Binding | null): CheckRuntime & {
    readonly commands: string[];
  } {
    const commands: string[] = [];
    return {
      commands,
      root: process.cwd(),
      files: memoryFiles([]),
      fileSets: {},
      binding,
      noBinding: 'there is none.',
      exec: command => {
        commands.push(command);
        return Promise.resolve({code: 0, timedOut: false, output: ''});
      },
      wrote: () => undefined,
    };
  }

  function casesOf(one: Control) {
    const check = one.checks[0];
    if (check?.type !== 'cases') throw new Error('expected a cases check');
    return check;
  }

  it('reads one answer a line, and ignores whatever else the adapter prints', () => {
    const answers = readAnswers(
      'starting\n{"case":0,"output":{"accepted":false}}\nnot json {\n{"case":1,"unsupported":true}\n'
    );
    expect([...answers.keys()]).toEqual([0, 1]);
  });

  it('pass when each answer is what the rule requires', () => {
    const verdict = judgeCases(casesOf(minLength), {
      ok: true,
      answers: readAnswers(
        '{"case":0,"output":{"accepted":false}}\n{"case":1,"output":{"accepted":true}}'
      ),
    });
    expect(verdict.status).toBe('pass');
  });

  it('fail when an answer is wrong or missing, and say which case', () => {
    const verdict = judgeCases(casesOf(minLength), {
      ok: true,
      answers: readAnswers('{"case":0,"output":{"accepted":true}}'),
    });
    expect(verdict.status).toBe('fail');
    expect(verdict.detail).toContain('7 characters');
    expect(verdict.detail).toContain('gave no answer');
  });

  it('are not judged without a binding, and nothing is run', async () => {
    // Arrange
    const runtime = runtimeWithout(null);

    // Act
    const answers = await runCases([minLength], runtime);
    const verdict = await judgeControl(minLength, runtime, answers);

    // Assert
    expect(verdict.status).toBe('unjudged');
    expect(runtime.commands).toEqual([]);
  });
});

describe('a command that judges the whole repository', () => {
  const binding = bindingSchema.parse({
    framework: 'shell',
    adapter: {command: 'node adapter.mjs', files: ['adapter.mjs']},
    concepts: {
      layering: {
        means: 'a dependency rule',
        check: {type: 'command', run: 'depcruise {{target}}'},
        samples: {
          good: [{path: 'a.ts', content: ''}],
          bad: [{path: 'b.ts', content: ''}],
        },
      },
    },
  });
  let root: string;
  let sent: Array<{command: string; cwd: string | undefined}>;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-whole-'));
    sent = [];
  });

  afterEach(() => {
    fs.rmSync(root, {recursive: true, force: true});
  });

  const runtime = (): CheckRuntime => ({
    root,
    files: memoryFiles([]),
    fileSets: {},
    binding,
    noBinding: 'there is none.',
    exec: (command, options) => {
      sent.push({command, cwd: options?.cwd});
      return Promise.resolve({code: 0, timedOut: false, output: ''});
    },
    wrote: () => undefined,
  });

  it.each([
    ['through a concept', {type: 'concept', concept: 'layering'}],
    [
      'by itself',
      {type: 'command', run: 'depcruise {{target}}', expectExit: 0},
    ],
  ] as const)(
    'is sent without a path of this machine: %s',
    async (_how, check) => {
      // Act
      const verdict = await judgeControl(
        {...control('auth.password.min-length'), checks: [check]},
        runtime(),
        new Map()
      );

      // Assert
      expect(verdict.status).toBe('pass');
      expect(sent).toEqual([{command: 'depcruise .', cwd: undefined}]);
    }
  );

  it('is sent without a path of this machine: the adapter', async () => {
    // Act
    await runCases([control('auth.password.min-length')], runtime());

    // Assert
    expect(sent).toEqual([
      {
        command: expect.stringMatching(
          /^node adapter\.mjs \.lilcaddie\/state\/standards\/cases-[0-9a-f]{16}\.jsonl$/
        ) as unknown,
        cwd: undefined,
      },
    ]);
  });
});

describe('HTTP checks against a running service', () => {
  let server: http.Server | undefined;

  afterEach(async () => {
    const open = server;
    server = undefined;
    if (open !== undefined) {
      await new Promise<void>(done =>
        open.close(() => {
          done();
        })
      );
    }
  });

  async function serve(handler: http.RequestListener): Promise<string> {
    const created = http.createServer(handler);
    server = created;
    await new Promise<void>(done => created.listen(0, '127.0.0.1', done));
    const {port} = created.address() as AddressInfo;
    return `http://127.0.0.1:${port}`;
  }

  function runtimeFor(baseUrl: string): CheckRuntime {
    return {
      root: process.cwd(),
      files: memoryFiles([]),
      fileSets: {},
      binding: bindingSchema.parse({
        framework: 'test',
        service: {baseUrl, sessionCookie: '__Host-sid'},
        endpoints: {
          home: {method: 'GET', path: '/'},
          'session-start': {method: 'POST', path: '/login', json: {user: 't'}},
          authenticated: {method: 'GET', path: '/me'},
          logout: {method: 'POST', path: '/logout'},
        },
      }),
      noBinding: '',
      exec: () => Promise.resolve({code: 1, timedOut: false, output: ''}),
      wrote: () => undefined,
    };
  }

  it('pass a header rule the service meets, and fail one it does not', async () => {
    // Arrange
    const baseUrl = await serve((_request, response) => {
      response.setHeader(
        'strict-transport-security',
        'max-age=63072000; includeSubDomains'
      );
      response.setHeader('x-content-type-options', 'sniff');
      response.end('ok');
    });

    // Act
    const hsts = await judgeControl(
      control('web.hsts'),
      runtimeFor(baseUrl),
      new Map()
    );
    const nosniff = await judgeControl(
      control('web.nosniff'),
      runtimeFor(baseUrl),
      new Map()
    );

    // Assert
    expect(hsts.status).toBe('pass');
    expect(nosniff.status).toBe('fail');
    expect(nosniff.checks[0]?.detail).toContain('x-content-type-options');
  });

  it('carry the session across steps, and fail a logout that leaves it working', async () => {
    // Arrange
    const baseUrl = await serve((request, response) => {
      if (request.url === '/login') {
        response.setHeader(
          'set-cookie',
          '__Host-sid=abc; Path=/; Secure; HttpOnly; SameSite=Lax'
        );
        response.end('in');
        return;
      }
      if (request.url === '/me') {
        response.statusCode =
          request.headers.cookie?.includes('__Host-sid=abc') === true
            ? 200
            : 401;
      }
      response.end();
    });

    // Act
    const logout = await judgeControl(
      control('session.ended-on-logout'),
      runtimeFor(baseUrl),
      new Map()
    );
    const httponly = await judgeControl(
      control('session.cookie-httponly'),
      runtimeFor(baseUrl),
      new Map()
    );

    // Assert
    expect(httponly.status).toBe('pass');
    expect(logout.status).toBe('fail');
    expect(logout.checks[0]?.detail).toContain('answered 200');
  });

  it('fail a logout that only clears the cookie and leaves the session working', async () => {
    // Arrange
    const baseUrl = await serve((request, response) => {
      if (request.url === '/login') {
        response.setHeader('set-cookie', '__Host-sid=abc; Path=/; Secure');
      } else if (request.url === '/logout') {
        response.setHeader('set-cookie', '__Host-sid=; Path=/; Max-Age=0');
      } else if (request.headers.cookie !== '__Host-sid=abc') {
        response.statusCode = 401;
      }
      response.end();
    });

    // Act
    const logout = await judgeControl(
      control('session.ended-on-logout'),
      runtimeFor(baseUrl),
      new Map()
    );

    // Assert
    expect(logout.status).toBe('fail');
    expect(logout.checks[0]?.detail).toContain('answered 200');
  });

  it('are not judged when logging in set no session cookie', async () => {
    // Arrange
    const baseUrl = await serve((request, response) => {
      if (request.url === '/login') {
        response.statusCode = 302;
        response.setHeader('location', '/login');
        response.setHeader('set-cookie', 'theme=dark; Path=/');
      } else {
        response.statusCode = 403;
      }
      response.end();
    });
    const refused: Control = {
      ...control('session.ended-on-logout'),
      checks: [
        {
          type: 'http',
          session: 'session-start',
          steps: [
            {
              endpoint: 'home',
              repeat: 1,
              passWhen: 'every',
              expect: {status: [403]},
            },
          ],
        },
      ],
    };

    // Act
    const verdict = await judgeControl(refused, runtimeFor(baseUrl), new Map());

    // Assert
    expect(verdict.status).toBe('unjudged');
    expect(verdict.checks[0]?.detail).toContain('no cookie named __Host-sid');
  });

  it('go to the endpoint under the path of the base address', async () => {
    // Arrange
    const asked: Array<string | undefined> = [];
    const baseUrl = await serve((request, response) => {
      asked.push(request.url);
      response.end();
    });

    // Act
    for (const base of [`${baseUrl}/api`, `${baseUrl}/api/`, baseUrl]) {
      await judgeControl(control('web.nosniff'), runtimeFor(base), new Map());
    }

    // Assert
    expect(asked).toEqual(['/api/', '/api/', '/']);
  });

  it('fail when the service cannot be reached, rather than take it as met', async () => {
    const verdict = await judgeControl(
      control('web.hsts'),
      runtimeFor('http://127.0.0.1:9'),
      new Map()
    );
    expect(verdict.status).toBe('fail');
    expect(verdict.checks[0]?.detail).toContain('could not be reached');
  });

  it('judge a cookie against the patterns a rule gives', () => {
    const problems = shortfalls(
      {
        status: 200,
        headers: new Headers(),
        setCookies: ['__Host-sid=1; Path=/; Secure'],
        body: '',
      },
      {cookie: [{pattern: ';\\s*httponly(;|$)', flags: 'i', absent: false}]},
      '__Host-sid'
    );
    expect(problems.join(' ')).toContain('does not match');
  });
});
