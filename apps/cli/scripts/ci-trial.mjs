import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const cli = fileURLToPath(new URL('../dist/lilcaddie.js', import.meta.url));
const EXIT_OK = 0;
const EXIT_ERROR = 1;
const EXIT_NOT_YET = 2;

const GIT_TIMEOUT_MS = 30_000;
const CLI_TIMEOUT_MS = 120_000;
const CLEANUP_RETRIES = 5;
const CLEANUP_RETRY_DELAY_MS = 200;

const LOOP_FILE = '.lilcaddie/loops/change.json';
const MARKER = 'ran.txt';
const TESTS_PASS = 'echo tests ran';

// Left in place so that the CLI still refuses inside an agent's process.
const AGENT_MARKERS = [
  'LILCADDIE_DRIVER',
  'LILCADDIE_GATE',
  'LILCADDIE_SANDBOX',
];

function inheritedEnv(dropped) {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !dropped(name.toUpperCase()))
  );
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-ci-trial-'));
const noGitConfig = path.join(scratch, 'gitconfig');
fs.writeFileSync(noGitConfig, '');

const gitEnv = {
  ...inheritedEnv(name => name.startsWith('GIT_')),
  GIT_CONFIG_GLOBAL: noGitConfig,
  GIT_CONFIG_NOSYSTEM: '1',
};

const cliEnv = {
  ...inheritedEnv(
    name =>
      name === 'FORCE_COLOR' ||
      (name.startsWith('LILCADDIE_') && !AGENT_MARKERS.includes(name))
  ),
  NO_COLOR: '1',
};

function loop(command) {
  return {
    name: 'change',
    phases: [
      {
        id: 'build',
        gates: [
          {type: 'command', run: command},
          {type: 'file', path: 'src/*.txt'},
          {type: 'evidence', kind: 'reviewed'},
        ],
      },
      {
        id: 'ship',
        gates: [
          {type: 'command', run: command},
          {type: 'grep', path: 'src/**', pattern: 'FIXME', absent: true},
          {type: 'approval'},
        ],
      },
    ],
  };
}

function howItEnded(result) {
  if (result.error !== undefined) return result.error.message;
  if (result.signal !== null) return `ended by ${result.signal}`;
  return `exit code ${result.status}`;
}

function git(cwd, ...args) {
  const result = spawnSync(
    'git',
    [
      '-c',
      'user.name=trial',
      '-c',
      'user.email=trial@example.invalid',
      ...args,
    ],
    {
      cwd,
      env: gitEnv,
      encoding: 'utf8',
      timeout: GIT_TIMEOUT_MS,
      stdio: ['ignore', 'ignore', 'pipe'],
    }
  );
  if (result.status !== 0) {
    throw new Error(
      `git ${args.join(' ')}: ${howItEnded(result)}\n${result.stderr ?? ''}`
    );
  }
}

function write(root, relative, content) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(
    file,
    typeof content === 'string'
      ? content
      : `${JSON.stringify(content, null, 2)}\n`
  );
}

function commitAll(root, message) {
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', message);
}

const upstream = path.join(scratch, 'upstream');
const stepSummary = process.env['GITHUB_STEP_SUMMARY'];
const summary =
  stepSummary === undefined || stepSummary === ''
    ? path.join(scratch, 'summary.md')
    : stepSummary;

function makeUpstream() {
  fs.mkdirSync(upstream);
  git(upstream, 'init', '-q', '-b', 'main');
  write(upstream, LOOP_FILE, loop(TESTS_PASS));
  write(upstream, 'src/a.txt', 'fine\n');
  commitAll(upstream, 'base');
}

// A pull request is checked out as a commit on no branch, with the base as origin/main.
function pullRequest(name, change) {
  const root = path.join(scratch, name);
  git(scratch, 'clone', '-q', pathToFileURL(upstream).href, name);
  git(root, 'checkout', '-q', '-b', 'change');
  change(root);
  commitAll(root, name);
  git(root, 'checkout', '-q', '--detach');
  return root;
}

function shallowPullRequest(name) {
  const source = pullRequest(`${name}-source`, root => {
    write(root, 'src/b.txt', 'more\n');
  });
  git(
    scratch,
    'clone',
    '-q',
    '--depth',
    '1',
    '--branch',
    'change',
    pathToFileURL(source).href,
    name
  );
  return path.join(scratch, name);
}

const CASES = [
  {
    name: 'gates-pass',
    title: 'A pull request whose gates pass',
    code: EXIT_OK,
    says: /passed: every repository-only gate/,
    summarySays: /^## lilcaddie: `change` passed$/m,
    root: name =>
      pullRequest(name, root => {
        write(root, 'src/b.txt', 'more\n');
      }),
  },
  {
    name: 'gate-fails',
    title: 'A pull request that fails a gate',
    code: EXIT_NOT_YET,
    says: /failed: a gate of "change"/,
    summarySays: /^## lilcaddie: `change` failed$/m,
    root: name =>
      pullRequest(name, root => {
        write(root, 'src/b.txt', 'FIXME later\n');
      }),
  },
  {
    name: 'definitions-changed',
    title: 'A pull request that alters what would judge it',
    code: EXIT_NOT_YET,
    says: /not judged: this change alters what would judge it/,
    summarySays: /^## lilcaddie: `change` not judged$/m,
    ranNothing: true,
    root: name =>
      pullRequest(name, root => {
        write(root, LOOP_FILE, loop(`echo ran> ${MARKER}`));
      }),
  },
  {
    name: 'base-not-fetched',
    title: 'A checkout of one commit, without the base',
    code: EXIT_ERROR,
    says: /could not be compared with "origin\/main"/,
    summarySays: null,
    root: shallowPullRequest,
  },
];

function summarySize() {
  return fs.existsSync(summary) ? fs.statSync(summary).size : 0;
}

function addedToSummary(from) {
  return fs.readFileSync(summary).subarray(from).toString('utf8');
}

function tryCase(testCase) {
  const root = testCase.root(testCase.name);
  fs.appendFileSync(summary, `\n# Trial: ${testCase.title}\n\n`);
  const before = summarySize();
  const result = spawnSync(
    process.execPath,
    [
      cli,
      'ci',
      '--loop',
      'change',
      '--base',
      'origin/main',
      '--trust-base',
      '--summary',
      summary,
    ],
    {cwd: root, env: cliEnv, encoding: 'utf8', timeout: CLI_TIMEOUT_MS}
  );
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  const verdict = addedToSummary(before);
  const problems = [];
  if (result.status !== testCase.code) {
    problems.push(`${howItEnded(result)}, expected exit code ${testCase.code}`);
  }
  if (!testCase.says.test(output)) {
    problems.push(`its output does not match ${testCase.says}`);
  }
  if (testCase.summarySays === null && verdict !== '') {
    problems.push('it wrote a summary, and was expected to write none');
  }
  if (testCase.summarySays !== null && !testCase.summarySays.test(verdict)) {
    problems.push(`its summary does not match ${testCase.summarySays}`);
  }
  if (testCase.ranNothing === true && fs.existsSync(path.join(root, MARKER))) {
    problems.push('the changed gate was run');
  }
  const passed = problems.length === 0;
  fs.appendFileSync(
    summary,
    `\nTrial: expected exit code ${testCase.code}${testCase.summarySays === null ? ' and no verdict' : ''}; ${howItEnded(result)}. ${passed ? 'As expected.' : 'NOT as expected.'}\n`
  );
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${testCase.title}`);
  for (const problem of problems) console.log(`     ${problem}`);
  if (!passed) console.log(output.replace(/^/gm, '     | '));
  return passed;
}

let failed = 0;
try {
  makeUpstream();
  for (const testCase of CASES) {
    if (!tryCase(testCase)) failed += 1;
  }
} finally {
  try {
    fs.rmSync(scratch, {
      recursive: true,
      force: true,
      maxRetries: CLEANUP_RETRIES,
      retryDelay: CLEANUP_RETRY_DELAY_MS,
    });
  } catch (error) {
    console.log(`${scratch} could not be removed: ${String(error)}`);
  }
}
if (failed > 0) {
  console.log(`${failed} of ${CASES.length} did not come out as expected.`);
  process.exitCode = 1;
}
