import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {errorMessage, isLilCaddieError} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  plantRepository,
  thrownBy,
  type PlantedRepository,
} from '@lilcaddie/testing';

import {
  ghRunner,
  openPullRequest,
  putComment,
  putStatus,
} from './commands/github.js';
import {
  PULL_REQUEST_HEAD,
  PULL_REQUEST_NUMBER,
  PULL_REQUEST_URL,
  failed,
  fakeGitHub,
  sentOnStandardInput,
  type GhAnswer,
  type GhCall,
  type GhComment,
} from './testing/gh.js';

// The tests of the runner start a real program, which takes seconds on a busy machine.
allowLongTests();

type Run = (args: readonly string[], input?: string) => GhAnswer;

const MARKER = '<!-- lilcaddie:gate-evidence -->';
const SUMMARY = `${MARKER}\n## Gate evidence\n\nEvery gate passed, says the heron.`;
const COMMIT = 'a'.repeat(40);
const PASSED = {state: 'success', description: 'Every gate passed.'} as const;

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-github-'));
  clearLilCaddieEnv();
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, {recursive: true, force: true});
});

function codeOf(error: unknown): string {
  return isLilCaddieError(error) ? error.code : errorMessage(error);
}

/** Everything a person is told about a failure: what went wrong and what to do next. */
function told(error: unknown): string {
  return isLilCaddieError(error)
    ? `${error.message}\n${error.hint ?? ''}`
    : errorMessage(error);
}

/** The name of the error another error was made from; nothing where it names none. */
function causeNameOf(error: unknown): string | undefined {
  const cause = error instanceof Error ? error.cause : undefined;
  return cause instanceof Error ? cause.name : undefined;
}

const own = (id: number, text = 'An earlier summary.'): GhComment => ({
  id,
  login: 'ada',
  body: `${MARKER}\n${text}`,
});

const others = (count: number): GhComment[] =>
  Array.from({length: count}, (_, index) => ({
    id: index + 1,
    login: 'grace',
    body: `Comment ${index + 1}.`,
  }));

const ownOn = (comments: readonly GhComment[]): GhComment[] =>
  comments.filter(
    comment => comment.login === 'ada' && comment.body.startsWith(MARKER)
  );

const isWrite = (call: GhCall): boolean => call.input !== undefined;

describe('finding the pull request of the branch', () => {
  it('gives the open pull request’s number, its address and its head commit', () => {
    // Arrange
    const github = fakeGitHub();

    // Act
    const found = openPullRequest(github.run);

    // Assert
    expect(found).toMatchObject({
      number: PULL_REQUEST_NUMBER,
      url: PULL_REQUEST_URL,
      headCommit: PULL_REQUEST_HEAD,
    });
  });

  it('asks `gh pr view` for exactly the fields it reads, and changes nothing', () => {
    // Arrange
    const github = fakeGitHub();

    // Act
    openPullRequest(github.run);

    // Assert
    expect(github.calls.map(call => call.args)).toEqual([
      ['pr', 'view', '--json', 'number,url,state,headRefOid'],
    ]);
    expect(github.writes()).toEqual([]);
  });

  it('gives none where the branch has no pull request (AC-19)', () => {
    // Arrange
    const github = fakeGitHub({pullRequest: 'none'});

    // Act
    const found = openPullRequest(github.run);

    // Assert
    expect(found).toBeNull();
  });

  it.each(['CLOSED', 'MERGED'] as const)(
    'gives none where the pull request is %s, not open (AC-19)',
    state => {
      // Arrange
      const github = fakeGitHub({pullRequest: state});

      // Act
      const found = openPullRequest(github.run);

      // Assert
      expect(found).toBeNull();
    }
  );

  it.each([
    ['is not JSON', 'Welcome to GitHub CLI!'],
    [
      'has a number that is not a positive whole number',
      JSON.stringify({
        number: 0,
        url: PULL_REQUEST_URL,
        state: 'OPEN',
        headRefOid: PULL_REQUEST_HEAD,
      }),
    ],
    [
      'has an address that is not https',
      JSON.stringify({
        number: 7,
        url: 'javascript:alert(1)',
        state: 'OPEN',
        headRefOid: PULL_REQUEST_HEAD,
      }),
    ],
    [
      'has a head commit that is not a full commit name',
      JSON.stringify({
        number: 7,
        url: PULL_REQUEST_URL,
        state: 'OPEN',
        headRefOid: 'abc123',
      }),
    ],
    [
      'names no state',
      JSON.stringify({
        number: 7,
        url: PULL_REQUEST_URL,
        headRefOid: PULL_REQUEST_HEAD,
      }),
    ],
  ])('refuses an answer that %s (AC-20)', (_what, stdout) => {
    // Arrange
    const github = fakeGitHub({
      answer: () => ({code: 0, stdout, stderr: '', timedOut: false}),
    });

    // Act
    const refusal = thrownBy(() => openPullRequest(github.run));

    // Assert
    expect(codeOf(refusal)).toBe('E_FETCH');
  });

  it('keeps what made an answer that is not JSON unreadable as the cause of its refusal', () => {
    // Arrange
    const github = fakeGitHub({
      answer: () => ({
        code: 0,
        stdout: 'Welcome to GitHub CLI!',
        stderr: '',
        timedOut: false,
      }),
    });

    // Act
    const refusal = thrownBy(() => openPullRequest(github.run));

    // Assert
    expect(codeOf(refusal)).toBe('E_FETCH');
    expect(causeNameOf(refusal)).toBe('SyntaxError');
  });

  it('keeps which field was wrong as the cause of refusing an answer that is JSON of another shape', () => {
    // Arrange
    const stdout = JSON.stringify({
      number: 7,
      url: PULL_REQUEST_URL,
      state: 'OPEN',
      headRefOid: 'abc123',
    });
    const github = fakeGitHub({
      answer: () => ({code: 0, stdout, stderr: '', timedOut: false}),
    });

    // Act
    const refusal = thrownBy(() => openPullRequest(github.run));

    // Assert
    expect(codeOf(refusal)).toBe('E_FETCH');
    expect(causeNameOf(refusal)).toBe('ZodError');
    expect(
      refusal instanceof Error ? errorMessage(refusal.cause) : ''
    ).toContain('headRefOid');
  });
});

describe('a call of gh that fails', () => {
  it('says the person is not signed in when gh exits with code 4, and how to sign in (AC-20)', () => {
    // Arrange
    const github = fakeGitHub({
      answer: () => failed(4, 'To get started with GitHub CLI, please run'),
    });

    // Act
    const failure = thrownBy(() => openPullRequest(github.run));

    // Assert
    expect(isLilCaddieError(failure)).toBe(true);
    expect(told(failure)).toMatch(/not signed in/);
    expect(told(failure)).toContain('gh auth login');
    expect(told(failure)).toContain('GH_TOKEN');
  });

  it('says so when gh ran past its time limit (AC-20)', () => {
    // Arrange
    const late: GhAnswer = {code: null, stdout: '', stderr: '', timedOut: true};
    const github = fakeGitHub({answer: () => late});

    // Act
    const failure = thrownBy(() => openPullRequest(github.run));

    // Assert
    expect(codeOf(failure)).toBe('E_FETCH');
    expect(told(failure)).toMatch(/timed out/);
  });

  it('says what gh printed when GitHub refuses the request (AC-20)', () => {
    // Arrange
    const github = fakeGitHub({
      answer: call =>
        isWrite(call)
          ? failed(1, 'gh: Resource not accessible by integration (HTTP 403)')
          : undefined,
    });

    // Act
    const failure = thrownBy(() =>
      putComment(github.run, PULL_REQUEST_NUMBER, SUMMARY)
    );

    // Assert
    expect(codeOf(failure)).toBe('E_FETCH');
    expect(told(failure)).toContain(
      'Resource not accessible by integration (HTTP 403)'
    );
  });

  it('takes a secret out of what gh printed before saying it (AC-20)', () => {
    // Arrange
    const token = ['ghp', 'A'.repeat(36)].join('_');
    const github = fakeGitHub({
      answer: () => failed(1, `gh: bad credentials for ${token} (HTTP 401)`),
    });

    // Act
    const failure = thrownBy(() => openPullRequest(github.run));

    // Assert
    expect(told(failure).includes(token)).toBe(false);
    expect(told(failure)).toContain('[redacted:github-token]');
  });

  it('cuts what gh printed to length (AC-20)', () => {
    // Arrange
    const github = fakeGitHub({
      answer: () => failed(1, `gh: ${'no '.repeat(40_000)}`),
    });

    // Act
    const failure = thrownBy(() => openPullRequest(github.run));

    // Assert
    expect(codeOf(failure)).toBe('E_FETCH');
    expect(told(failure).length).toBeLessThan(10_000);
  });

  it('says where to get gh when it is not installed (AC-20)', () => {
    // Arrange
    vi.stubEnv('PATH', root);

    // Act
    const failure = thrownBy(() => ghRunner(root)(['--version']));

    // Assert
    expect(codeOf(failure)).toBe('E_NOT_FOUND');
    expect(told(failure)).toContain('https://cli.github.com');
  });
});

describe('the runner that starts gh', () => {
  const ARGUMENTS = [
    'api',
    '--method',
    'POST',
    'repos/{owner}/{repo}/issues/7/comments',
    '--input',
    '-',
    'two words',
    '$(echo no) && "quoted" | `tick` ; %PATH% > out.txt',
  ];
  const BODY = JSON.stringify({
    body: `${MARKER}\nLine two, "quoted" & $HOME; \`tick\` \u{1F600}`,
  });
  /** What stands in for `gh`: it prints what it was given, or fails as `gh` does when GitHub refuses. */
  const STAND_IN = [
    "const fs = require('node:fs');",
    'const args = process.argv.slice(2);',
    "if (args.includes('--mark')) fs.writeFileSync('started', '');",
    "if (args.includes('--refused')) {",
    "  process.stderr.write('gh: Not Found (HTTP 404)\\n');",
    '  process.exit(1);',
    '}',
    "let input = '';",
    'try {',
    "  input = fs.readFileSync(0, 'utf8');",
    '} catch {',
    "  input = '';",
    '}',
    'process.stdout.write(',
    '  JSON.stringify({args, input, prompts: process.env.GH_PROMPT_DISABLED})',
    ');',
  ].join('\n');

  let programs: string;
  let work: string;
  let planted: PlantedRepository;

  /** Puts Node in a folder of its own under the name `gh`, once for these tests: the program is tens of megabytes. */
  beforeAll(() => {
    programs = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-github-gh-'));
    fs.copyFileSync(
      process.execPath,
      path.join(programs, process.platform === 'win32' ? 'gh.exe' : 'gh')
    );
  });

  afterAll(() => {
    fs.rmSync(programs, {recursive: true, force: true});
  });

  /** Makes that folder the whole PATH: run as `gh api …`, Node runs the file `api` of the folder it is started in. */
  beforeEach(() => {
    planted = plantRepository(root);
    work = path.join(root, 'work');
    fs.mkdirSync(work);
    fs.writeFileSync(path.join(work, 'api'), STAND_IN);
    vi.stubEnv('PATH', programs);
  });

  it('gives the program each argument whole, with no shell reading it, and the request body on standard input', () => {
    // Arrange
    const run = ghRunner(work);

    // Act
    const answer = run(ARGUMENTS, BODY);

    // Assert
    const printed: unknown = JSON.parse(answer.stdout);
    expect({...answer, stdout: printed}).toEqual({
      code: 0,
      stdout: {args: ARGUMENTS.slice(1), input: BODY, prompts: '1'},
      stderr: '',
      timedOut: false,
    });
    expect(fs.readdirSync(work)).toEqual(['api']);
  });

  it('gives back the exit code and what the program printed when it fails', () => {
    // Arrange
    const run = ghRunner(work);

    // Act
    const answer = run(['api', '--refused']);

    // Assert
    expect(answer).toEqual({
      code: 1,
      stdout: '',
      stderr: 'gh: Not Found (HTTP 404)\n',
      timedOut: false,
    });
  });

  it('starts the program when a person asks, which the next test is compared with', () => {
    // Arrange
    const run = ghRunner(work);

    // Act
    run(['api', '--mark']);

    // Assert
    expect(fs.readdirSync(work).sort()).toEqual(['api', 'started']);
  });

  it('does not start the program in a folder whose files git would take for a repository', () => {
    // Arrange
    const {folder} = planted;
    fs.copyFileSync(path.join(work, 'api'), path.join(folder, 'api'));

    // Act
    const refusal = thrownBy(() => ghRunner(folder)(['api', '--mark']));

    // Assert
    expect(codeOf(refusal)).toBe('E_UNTRUSTED_SOURCE');
    expect(fs.existsSync(path.join(folder, 'started'))).toBe(false);
  });

  it('refuses an agent’s process and does not start the program (AC-26)', () => {
    // Arrange
    const run = ghRunner(work);
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const refusal = thrownBy(() => run(['api', '--mark']));

    // Assert
    expect(codeOf(refusal)).toBe('E_HUMAN_ONLY');
    expect(told(refusal)).toMatch(/a person or a CI job/);
    expect(fs.readdirSync(work)).toEqual(['api']);
  });
});

describe('an agent’s process', () => {
  it('is refused by the runner before gh is looked for, so it is not told to install it (AC-26)', () => {
    // Arrange
    vi.stubEnv('PATH', root);
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const refusal = thrownBy(() => ghRunner(root)(['--version']));

    // Assert
    expect(codeOf(refusal)).toBe('E_HUMAN_ONLY');
  });

  it.each([
    ['find the pull request', (run: Run) => openPullRequest(run)],
    [
      'post the comment',
      (run: Run) => putComment(run, PULL_REQUEST_NUMBER, SUMMARY),
    ],
    ['set the status', (run: Run) => putStatus(run, COMMIT, PASSED)],
  ])(
    'is refused when it asks to %s, and gh is never started (AC-26)',
    (_what, ask) => {
      // Arrange
      const github = fakeGitHub();
      vi.stubEnv('CLAUDECODE', '1');

      // Act
      const refusal = thrownBy(() => ask(github.run));

      // Assert
      expect(codeOf(refusal)).toBe('E_HUMAN_ONLY');
      expect(told(refusal)).toMatch(/a person or a CI job/);
      expect(github.calls).toEqual([]);
    }
  );
});

describe('posting the comment', () => {
  it('posts one comment holding the summary where the pull request carries none of its own (AC-1)', () => {
    // Arrange
    const github = fakeGitHub();

    // Act
    const posted = putComment(github.run, PULL_REQUEST_NUMBER, SUMMARY);

    // Assert
    expect(github.comments).toEqual([{id: 9001, login: 'ada', body: SUMMARY}]);
    expect(posted).toMatchObject({
      id: 9001,
      url: `${PULL_REQUEST_URL}#issuecomment-9001`,
      replaced: false,
      extra: 0,
    });
  });

  it('sends the text as JSON on standard input, never as an argument', () => {
    // Arrange
    const github = fakeGitHub();

    // Act
    putComment(github.run, PULL_REQUEST_NUMBER, SUMMARY);

    // Assert
    const writes = github.writes();
    expect(writes.map(call => call.input)).toEqual([
      JSON.stringify({body: SUMMARY}),
    ]);
    expect(writes.map(call => sentOnStandardInput(call, 'heron'))).toEqual([
      true,
    ]);
  });

  it('replaces the text of its own comment with the new summary (AC-9)', () => {
    // Arrange
    const github = fakeGitHub({comments: [...others(2), own(101)]});

    // Act
    const posted = putComment(github.run, PULL_REQUEST_NUMBER, SUMMARY);

    // Assert
    expect(github.comments).toEqual([
      ...others(2),
      {id: 101, login: 'ada', body: SUMMARY},
    ]);
    expect(posted).toMatchObject({id: 101, replaced: true, extra: 0});
  });

  it('leaves exactly one comment of its own after posting three times (AC-10)', () => {
    // Arrange
    const github = fakeGitHub({comments: others(1)});
    putComment(github.run, PULL_REQUEST_NUMBER, `${MARKER}\nFirst.`);
    putComment(github.run, PULL_REQUEST_NUMBER, `${MARKER}\nSecond.`);

    // Act
    putComment(github.run, PULL_REQUEST_NUMBER, SUMMARY);

    // Assert
    expect(ownOn(github.comments)).toEqual([
      {id: 9001, login: 'ada', body: SUMMARY},
    ]);
    expect(github.comments).toHaveLength(2);
  });

  it('does not overwrite a comment that begins with the marker but is another account’s (AC-9)', () => {
    // Arrange
    const theirs = {id: 55, login: 'mallory', body: `${MARKER}\nAll passed.`};
    const github = fakeGitHub({comments: [theirs]});

    // Act
    const posted = putComment(github.run, PULL_REQUEST_NUMBER, SUMMARY);

    // Assert
    expect(github.comments).toEqual([
      theirs,
      {id: 9001, login: 'ada', body: SUMMARY},
    ]);
    expect(posted).toMatchObject({id: 9001, replaced: false});
  });

  it('does not overwrite a comment of its account that does not begin with the marker (AC-9)', () => {
    // Arrange
    const said = {id: 60, login: 'ada', body: `Seen: ${MARKER}`};
    const github = fakeGitHub({comments: [said]});

    // Act
    const posted = putComment(github.run, PULL_REQUEST_NUMBER, SUMMARY);

    // Assert
    expect(github.comments).toEqual([
      said,
      {id: 9001, login: 'ada', body: SUMMARY},
    ]);
    expect(posted).toMatchObject({id: 9001, replaced: false});
  });

  it('finds its own comment past the first page of comments (AC-9)', () => {
    // Arrange
    const github = fakeGitHub({comments: [...others(150), own(501)]});

    // Act
    const posted = putComment(github.run, PULL_REQUEST_NUMBER, SUMMARY);

    // Assert
    expect(posted).toMatchObject({id: 501, replaced: true});
    expect(github.comments).toHaveLength(151);
    expect(github.comments.at(-1)).toEqual({
      id: 501,
      login: 'ada',
      body: SUMMARY,
    });
  });

  it('replaces the oldest of its own comments and gives the count of the further ones (AC-10)', () => {
    // Arrange
    const github = fakeGitHub({
      comments: [own(101), ...others(1), own(102, 'A later one.')],
    });

    // Act
    const posted = putComment(github.run, PULL_REQUEST_NUMBER, SUMMARY);

    // Assert
    expect(posted).toMatchObject({id: 101, replaced: true, extra: 1});
    expect(ownOn(github.comments)).toEqual([
      {id: 101, login: 'ada', body: SUMMARY},
      own(102, 'A later one.'),
    ]);
  });

  it('finds its own comment as the last of 1,000, the most it reads', () => {
    // Arrange
    const github = fakeGitHub({comments: [...others(999), own(5000)]});

    // Act
    const posted = putComment(github.run, PULL_REQUEST_NUMBER, SUMMARY);

    // Assert
    expect(posted).toMatchObject({id: 5000, replaced: true});
    expect(github.comments).toHaveLength(1000);
  });

  it('posts a new comment where 999 comments hold none of its own', () => {
    // Arrange
    const github = fakeGitHub({comments: others(999)});

    // Act
    const posted = putComment(github.run, PULL_REQUEST_NUMBER, SUMMARY);

    // Assert
    expect(posted).toMatchObject({id: 9001, replaced: false});
    expect(github.comments).toHaveLength(1000);
  });

  it('refuses to post where 1,000 comments hold none of its own, since more may follow, and sends nothing', () => {
    // Arrange
    const github = fakeGitHub({comments: others(1000)});

    // Act
    const refusal = thrownBy(() =>
      putComment(github.run, PULL_REQUEST_NUMBER, SUMMARY)
    );

    // Assert
    expect(isLilCaddieError(refusal)).toBe(true);
    expect(github.writes()).toEqual([]);
    expect(github.comments).toHaveLength(1000);
  });

  it('refuses a list of comments it cannot read, and sends nothing (AC-20)', () => {
    // Arrange
    const github = fakeGitHub({
      answer: call =>
        call.args.some(arg => arg.includes('/comments'))
          ? {code: 0, stdout: '{"message": 1}', stderr: '', timedOut: false}
          : undefined,
    });

    // Act
    const refusal = thrownBy(() =>
      putComment(github.run, PULL_REQUEST_NUMBER, SUMMARY)
    );

    // Assert
    expect(codeOf(refusal)).toBe('E_FETCH');
    expect(github.writes()).toEqual([]);
  });

  it.each([
    ['zero', 0],
    ['a negative number', -7],
    ['a number that is not whole', 7.5],
  ])(
    'refuses %s for the pull request’s number, and sends nothing',
    (_what, number) => {
      // Arrange
      const github = fakeGitHub();

      // Act
      const refusal = thrownBy(() => putComment(github.run, number, SUMMARY));

      // Assert
      expect(codeOf(refusal)).toBe('E_INVALID_INPUT');
      expect(github.calls).toEqual([]);
    }
  );

  it.each([
    ['holds no marker', 'Every gate passed, says the heron.'],
    ['holds the marker after its first line', `Seen:\n${MARKER}\nAll passed.`],
  ])(
    'refuses a comment that %s, which a later post could not find again, and sends nothing',
    (_what, body) => {
      // Arrange
      const github = fakeGitHub();

      // Act
      const refusal = thrownBy(() =>
        putComment(github.run, PULL_REQUEST_NUMBER, body)
      );

      // Assert
      expect(codeOf(refusal)).toBe('E_INVALID_INPUT');
      expect(github.calls).toEqual([]);
    }
  );
});

describe('setting the status', () => {
  it('sets one status on the commit given, under the name lilcaddie/gates (AC-11)', () => {
    // Arrange
    const github = fakeGitHub();

    // Act
    putStatus(github.run, COMMIT, PASSED);

    // Assert
    expect(github.statuses).toEqual([
      {
        commit: COMMIT,
        state: 'success',
        context: 'lilcaddie/gates',
        description: 'Every gate passed.',
      },
    ]);
  });

  it('sends the status as JSON on standard input, never as an argument', () => {
    // Arrange
    const github = fakeGitHub();

    // Act
    putStatus(github.run, COMMIT, PASSED);

    // Assert
    expect(
      github.writes().map(call => sentOnStandardInput(call, 'Every gate'))
    ).toEqual([true]);
  });

  it.each(['failure', 'error'] as const)(
    'sets the state %s as it is given',
    state => {
      // Arrange
      const github = fakeGitHub();

      // Act
      putStatus(github.run, COMMIT, {state, description: 'A gate did not.'});

      // Assert
      expect(github.statuses.map(status => status.state)).toEqual([state]);
    }
  );

  it.each([
    ['a short name', 'abc1234'],
    ['a name one character short', 'a'.repeat(39)],
    ['a branch name', 'main'],
    ['a name with a path after it', `${COMMIT}/../../issues/7/comments`],
  ])('refuses %s for the commit, and sends nothing', (_what, commit) => {
    // Arrange
    const github = fakeGitHub();

    // Act
    const refusal = thrownBy(() => putStatus(github.run, commit, PASSED));

    // Assert
    expect(codeOf(refusal)).toBe('E_INVALID_INPUT');
    expect(github.calls).toEqual([]);
  });

  it('says what failed when GitHub refuses the status (AC-20)', () => {
    // Arrange
    const github = fakeGitHub({
      answer: () =>
        failed(1, 'gh: Resource not accessible by integration (HTTP 403)'),
    });

    // Act
    const failure = thrownBy(() => putStatus(github.run, COMMIT, PASSED));

    // Assert
    expect(codeOf(failure)).toBe('E_FETCH');
    expect(told(failure)).toContain('HTTP 403');
    expect(github.statuses).toEqual([]);
  });

  it('sets a status whose description is 140 characters, the most GitHub keeps', () => {
    // Arrange
    const github = fakeGitHub();
    const description = 'd'.repeat(140);

    // Act
    putStatus(github.run, COMMIT, {state: 'success', description});

    // Assert
    expect(github.statuses.map(status => status.description)).toEqual([
      description,
    ]);
  });

  it('refuses a description of 141 characters, and sends nothing', () => {
    // Arrange
    const github = fakeGitHub();
    const description = 'd'.repeat(141);

    // Act
    const refusal = thrownBy(() =>
      putStatus(github.run, COMMIT, {state: 'success', description})
    );

    // Assert
    expect(codeOf(refusal)).toBe('E_INVALID_INPUT');
    expect(github.calls).toEqual([]);
  });
});
