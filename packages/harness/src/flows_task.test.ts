import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {
  instructionsLine,
  loadProject,
  openProject,
  type Engine,
  type OpenProject,
} from '@lilcaddie/core';
import {
  allowLongTests,
  clearLilCaddieEnv,
  printFile,
  writeFixture,
} from '@lilcaddie/testing';

import {findFlow, installFlow, listFlows} from './flows.js';

// Each test installs a flow into a git repository and drives a run through it.
allowLongTests();

let root: string;
const sessions: OpenProject[] = [];

const FLOW = 'task';
const SLUG = 'csv-export';
const PHASES = ['spec', 'plan', 'tests', 'build', 'review', 'check', 'ship'];
const SCANNERS = new Set(['sast_command', 'sca_command', 'secrets_command']);

function git(...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, stdio: 'ignore'}
  );
}

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};
const read = (relative: string): string =>
  fs.readFileSync(path.join(root, relative), 'utf8');
const doc = (name: string, body: string): void => {
  write(`docs/tasks/${SLUG}/${name}.md`, body);
};

/** The tests print GREEN, the integration tests INTEGRATED, each scanner CLEAN; a file not there yet is a failure. */
function variables(): Record<string, string> {
  return Object.fromEntries(
    Object.keys(findFlow(FLOW, root).manifest.variables).map(key => [
      key,
      key === 'test_command'
        ? printFile('GREEN')
        : key === 'integration_command'
          ? printFile('INTEGRATED')
          : SCANNERS.has(key)
            ? printFile('CLEAN')
            : '',
    ])
  );
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-task-'));
  clearLilCaddieEnv();
  fs.mkdirSync(path.join(root, '.lilcaddie'));
  installFlow(root, findFlow(FLOW, root), {variables: variables()});
  write('.gitignore', '.lilcaddie/state/\n');
  // The file the plan's units own and the review cites, two lines long.
  write('src/export.js', 'export const rows = [];\nexport const total = 0;\n');
  write('tests/export.test.js', 'the test\n');
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  git('add', '.');
  git('commit', '-q', '-m', 'base');
});

afterEach(() => {
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function engine(): Engine {
  const session = openProject(root);
  sessions.push(session);
  return session.engine;
}

async function refusal(run: Engine): Promise<string> {
  const advanced = await run.advance();
  if (advanced.outcome === 'concurrent' || advanced.outcome === 'not-active') {
    return advanced.outcome;
  }
  return advanced.results
    .filter(result => !result.pass)
    .map(result => result.message)
    .join(' | ');
}

async function advanceTo(run: Engine, phase: string): Promise<void> {
  const advanced = await run.advance();
  expect(
    advanced.outcome,
    advanced.outcome === 'concurrent' || advanced.outcome === 'not-active'
      ? advanced.outcome
      : advanced.results
          .filter(result => !result.pass)
          .map(result => `${result.gate}: ${result.message}`)
          .join('\n')
  ).toBe('advanced');
  expect(run.status().phase?.id).toBe(phase);
}

const SPEC = `# CSV export — specification

## Summary
Users can export their orders.

## Acceptance criteria
- **AC-1** WHEN a signed-in user requests an export THE SYSTEM SHALL return a CSV file.
- **AC-2** IF the user is not signed in THEN THE SYSTEM SHALL refuse with status 401.

## Non-goals
No Excel files.

## Open questions
None.
`;

const UNITS = `### U-1 Export logic
Files: \`src/export.js\`
Depends on: none
- [ ] T-1 [AC-1] Change exportOrders (\`src/export.js\`)

### U-2 Route
Files: \`src/route.js\`
Depends on: U-1
- [ ] T-2 [AC-1] [AC-2] Change the route (\`src/route.js\`)
`;

const plan = (ticked: boolean, units = UNITS): string =>
  `# Plan\n\n## Review of inputs\n- No conflicts.\n\n## Approach\nLogic first, then the route.\n\n## Work units\n\n${units.replaceAll('[ ]', ticked ? '[x]' : '[ ]')}`;

const REVIEW = [
  '## Scope',
  'The export and its route.',
  '',
  '## Spec compliance',
  '- AC-1 met — `src/export.js:1` does it.',
  '- AC-2 met — `src/export.js:2` does it.',
  '',
  '## Code quality',
  'Nothing to add.',
  '',
  '## Findings',
  'None.',
  '',
  '## Verdict',
  'As set.',
  '',
].join('\n');

function reviewed(run: Engine, verdict: 'approve' | 'changes'): void {
  const issued = run.issueInstructions();
  doc('review', `${REVIEW}\n${instructionsLine(issued.fingerprint)}\n`);
  run.addEvidence({
    kind: 'review',
    summary: 'read the diff',
    method: 'separate',
  });
  run.setOutput('review_verdict', verdict);
}

async function toPlan(run: Engine): Promise<void> {
  run.startRun(FLOW, {goal: 'Let users export their orders'});
  run.setOutput('slug', SLUG);
  run.setOutput('has_ui', false);
  doc('spec', SPEC);
  await advanceTo(run, 'plan');
}

async function toTests(run: Engine): Promise<void> {
  await toPlan(run);
  doc('plan', plan(false));
  await advanceTo(run, 'tests');
}

async function toBuild(run: Engine): Promise<void> {
  await toTests(run);
  await advanceTo(run, 'build');
}

/** The work as a build leaves it: one source file changed, every task ticked, the tests passing. */
function built(run: Engine): void {
  write('src/export.js', 'export const rows = [1];\nexport const total = 1;\n');
  doc('plan', plan(true));
  write('GREEN', 'tests pass\n');
  run.setOutput('summary', 'Users can export their orders as CSV.');
}

async function toReview(run: Engine): Promise<void> {
  await toBuild(run);
  built(run);
  await advanceTo(run, 'review');
}

async function toCheck(run: Engine): Promise<void> {
  await toReview(run);
  reviewed(run, 'approve');
  await advanceTo(run, 'check');
}

const loopFileSchema = z.object({
  phases: z.array(
    z.object({
      id: z.string(),
      protect: z.array(z.string()).optional(),
      reviewer: z.object({template: z.string()}).optional(),
      gates: z.array(
        z.object({
          type: z.string(),
          name: z.string().optional(),
          options: z.record(z.string(), z.unknown()).optional(),
        })
      ),
    })
  ),
});

const loopFile = (): z.infer<typeof loopFileSchema> =>
  loopFileSchema.parse(JSON.parse(read(`.lilcaddie/loops/${FLOW}.json`)));

describe('the task flow, as it is installed', () => {
  it('is one of the flows lilcaddie ships (AC-21)', () => {
    expect(listFlows().map(flow => flow.manifest.name)).toContain(FLOW);
  });

  it('has exactly seven phases, in this order (AC-22)', () => {
    const loop = loadProject(root).loops.get(FLOW);

    expect(loop?.phases.map(phase => phase.id)).toEqual(PHASES);
  });

  it('brings one skill for each of its phases (AC-23)', () => {
    const skills = PHASES.map(phase =>
      fs.existsSync(
        path.join(root, `.lilcaddie/skills/lilcaddie-task-${phase}/SKILL.md`)
      )
    );

    expect(skills).toEqual([true, true, true, true, true, true, true]);
  });

  it('brings a command that starts it from a harness (AC-24)', () => {
    const command = read('.lilcaddie/commands/lilcaddie-task.md');

    expect(command).toContain('Call `loop_start` with `loop` set to `task`');
  });

  it('protects the test files in every phase after they are written (AC-29)', () => {
    const kept = loopFile()
      .phases.filter(phase => (phase.protect ?? []).includes('**/*.test.*'))
      .map(phase => phase.id);

    expect(kept).toEqual(['build', 'review', 'check', 'ship']);
  });

  it('counts the size of the whole run, with a limit of 25 files (AC-30)', () => {
    const size = loopFile()
      .phases.find(phase => phase.id === 'build')
      ?.gates.find(gate => gate.name === 'change-size');

    expect(size?.options).toEqual({
      maxFiles: 25,
      since: 'run',
      ignore: ['docs/tasks/', '.lilcaddie/reports/'],
    });
  });

  it('counts the size of the whole run again in the check phase, as in the build phase', () => {
    const sizes = loopFile()
      .phases.filter(phase =>
        phase.gates.some(gate => gate.name === 'change-size')
      )
      .map(phase => phase.id);
    const check = loopFile()
      .phases.find(phase => phase.id === 'check')
      ?.gates.find(gate => gate.name === 'change-size');

    expect(sizes).toEqual(['build', 'check']);
    expect(check?.options).toEqual({
      maxFiles: 25,
      since: 'run',
      ignore: ['docs/tasks/', '.lilcaddie/reports/'],
    });
  });

  it('has its review made from instructions lilcaddie issues (AC-32)', () => {
    const review = loopFile().phases.find(phase => phase.id === 'review');

    expect(review?.reviewer?.template).toBe('task-review-instructions');
    expect(review?.gates.map(gate => gate.type)).toContain('instructed');
    expect(
      fs.existsSync(
        path.join(root, '.lilcaddie/artifacts/task-review-instructions.md')
      )
    ).toBe(true);
  });

  it('tells the builder what to do when the run came back from the check phase', () => {
    const skill = read('.lilcaddie/skills/lilcaddie-task-build/SKILL.md');

    expect(skill).toMatch(/came back from the `check` phase/);
  });

  it('asks the agent for three documents and no more: the spec, the plan and the review (AC-37)', () => {
    const documents = new Set(
      loopFile()
        .phases.flatMap(phase => phase.gates)
        .filter(gate => gate.name === 'doc-complete')
        .flatMap(gate => {
          const named = gate.options?.['doc'];
          return typeof named === 'string' ? [named] : [];
        })
    );

    expect([...documents].sort()).toEqual(['plan', 'review', 'spec']);
  });
});

describe('the task flow, run', () => {
  it('takes a change from its spec to a person’s approval (AC-36)', async () => {
    // Arrange
    const run = engine();
    await toCheck(run);
    write('CLEAN', 'no findings\n');
    write('INTEGRATED', 'integration tests pass\n');
    await advanceTo(run, 'ship');

    // Act
    const beforeApproval = await run.advance();
    run.approveRun(undefined, {by: 'chris'});
    const afterApproval = await run.advance();

    // Assert
    expect(beforeApproval.outcome).toBe('escalated');
    expect(afterApproval.outcome).toBe('completed');
    expect(run.verifyLedger().ok).toBe(true);
  });

  it('wants numbered acceptance criteria in the spec (AC-25)', async () => {
    // Arrange
    const run = engine();
    run.startRun(FLOW, {goal: 'A change'});
    run.setOutput('slug', SLUG);
    run.setOutput('has_ui', false);
    doc(
      'spec',
      SPEC.replaceAll('**AC-1**', 'First,').replaceAll('**AC-2**', 'Second,')
    );

    // Act
    const said = await refusal(run);

    // Assert
    expect(said).toMatch(/AC-1/);
    expect(run.status().phase?.id).toBe('spec');
  });

  it('wants every criterion of the spec named in the plan (AC-26)', async () => {
    // Arrange
    const run = engine();
    await toPlan(run);
    doc('plan', plan(false, UNITS.replace(' [AC-2]', '')));

    // Act
    const said = await refusal(run);

    // Assert
    expect(said).toMatch(/plan\.md does not mention AC-2 from .*spec\.md/);
    expect(run.status().phase?.id).toBe('plan');
  });

  it('runs the tests itself and refuses ones that pass before the work is done (AC-27)', async () => {
    // Arrange
    const run = engine();
    await toTests(run);
    write('GREEN', 'too early\n');

    // Act
    const said = await refusal(run);

    // Assert
    expect(said).toMatch(/passes, but the work is not done yet/);
    expect(run.status().phase?.id).toBe('tests');
  });

  it('runs the tests itself and refuses a build they fail on (AC-28)', async () => {
    // Arrange
    const run = engine();
    await toBuild(run);
    built(run);
    fs.rmSync(path.join(root, 'GREEN'));

    // Act
    const advanced = await run.advance();

    // Assert
    expect(advanced.outcome).toBe('retry');
    const failed =
      advanced.outcome === 'retry'
        ? advanced.results.filter(result => !result.pass).map(r => r.gate)
        : [];
    expect(failed).toEqual(['custom:tests-run']);
    expect(run.status().phase?.id).toBe('build');
  });

  it('refuses a build that edits a test (AC-29)', async () => {
    // Arrange
    const run = engine();
    await toBuild(run);
    built(run);
    write('tests/export.test.js', 'the test, weakened\n');

    // Act
    const said = await refusal(run);

    // Assert
    expect(said).toMatch(/protected in phase "build".*tests\/export\.test\.js/);
    expect(run.status().phase?.id).toBe('build');
  });

  it('takes a run of exactly 25 files (AC-30)', async () => {
    // Arrange: src/export.js and GREEN, and 23 more.
    const run = engine();
    await toBuild(run);
    built(run);
    for (let index = 0; index < 23; index++) {
      write(`src/part${index}.js`, `export const part${index} = ${index};\n`);
    }

    // Act
    const advanced = await run.advance();

    // Assert
    expect(advanced.outcome).toBe('advanced');
    expect(run.status().phase?.id).toBe('review');
  });

  it('stops a run of 26 files, with the count and the limit (AC-30)', async () => {
    // Arrange: src/export.js and GREEN, and 24 more.
    const run = engine();
    await toBuild(run);
    built(run);
    for (let index = 0; index < 24; index++) {
      write(`src/part${index}.js`, `export const part${index} = ${index};\n`);
    }

    // Act
    const said = await refusal(run);

    // Assert
    expect(said).toMatch(/touches 26 files; .* at most 25/);
    expect(run.status().phase?.id).toBe('build');
  });

  it('stops a run that changes a dependency file, and names it (AC-31)', async () => {
    // Arrange
    const run = engine();
    await toBuild(run);
    built(run);
    write('package.json', '{"dependencies": {"left-pad": "1.0.0"}}\n');

    // Act
    const said = await refusal(run);

    // Assert
    expect(said).toMatch(/This change touches package\.json/);
    expect(run.status().phase?.id).toBe('build');
  });

  it('does not pass a review made without the instructions lilcaddie issues (AC-32)', async () => {
    // Arrange
    const run = engine();
    await toReview(run);
    doc('review', REVIEW);
    run.addEvidence({
      kind: 'review',
      summary: 'read the diff',
      method: 'separate',
    });
    run.setOutput('review_verdict', 'approve');

    // Act
    const said = await refusal(run);

    // Assert
    expect(said).toMatch(/No instructions were issued/);
    expect(run.status().phase?.id).toBe('review');
  });

  it('sends work the review does not approve back, through the tests phase, to the build phase (AC-33)', async () => {
    // Arrange
    const run = engine();
    await toReview(run);
    reviewed(run, 'changes');

    // Act: the review fails twice, then the return visit passes through the tests phase.
    await run.advance();
    await run.advance();
    const sentBackTo = run.status().phase?.id;
    await run.advance();
    const thenAt = run.status().phase?.id;

    // Assert
    expect(sentBackTo).toBe('tests');
    expect(thenAt).toBe('build');
    // The reviewer's instructions, which lilcaddie wrote under .lilcaddie/, are not counted as the change.
    await advanceTo(run, 'review');
  });

  it('runs the scanners itself and refuses a finding (AC-34)', async () => {
    // Arrange: the scanners' file is not written, so each one fails.
    const run = engine();
    await toCheck(run);
    write('INTEGRATED', 'integration tests pass\n');

    // Act
    const said = await refusal(run);

    // Assert
    expect(said).toMatch(/semgrep/);
    expect(said).toMatch(/trivy/);
    expect(said).toMatch(/gitleaks/);
    expect(run.status().phase?.id).toBe('check');
  });

  it('sends work that fails the check phase three times back to the build phase', async () => {
    // Arrange: neither the scanners' file nor the integration tests' is written, so the check fails.
    const run = engine();
    await toCheck(run);

    // Act
    await run.advance();
    await run.advance();
    const afterTwo = run.status().phase?.id;
    await run.advance();
    const afterThree = run.status().phase?.id;

    // Assert
    expect(afterTwo).toBe('check');
    expect(afterThree).toBe('build');
  });

  it('refuses a dependency file changed in the check phase, though the scanners and integration tests pass', async () => {
    // Arrange
    const run = engine();
    await toCheck(run);
    write('CLEAN', 'no findings\n');
    write('INTEGRATED', 'integration tests pass\n');
    write('package.json', '{"dependencies": {"left-pad": "1.3.0"}}\n');

    // Act
    const advanced = await run.advance();

    // Assert
    const failed =
      advanced.outcome === 'retry'
        ? advanced.results.filter(result => !result.pass).map(r => r.gate)
        : [];
    expect(failed).toEqual(['custom:change-size']);
    expect(run.status().phase?.id).toBe('check');
  });

  it('runs the integration tests itself and refuses a failure (AC-35)', async () => {
    // Arrange: the integration tests' file is not written, so they fail.
    const run = engine();
    await toCheck(run);
    write('CLEAN', 'no findings\n');

    // Act
    const advanced = await run.advance();

    // Assert
    expect(advanced.outcome).toBe('retry');
    const failed =
      advanced.outcome === 'retry'
        ? advanced.results.filter(result => !result.pass).map(r => r.gate)
        : [];
    expect(failed).toEqual(['custom:tests-run']);
    expect(run.status().phase?.id).toBe('check');
  });
});

describe('the task flow, in a project that has taken up rule packs', () => {
  const PROFILE = '.lilcaddie/standards/profile.json';
  const TAGGED = SPEC.replace(
    '## Open questions',
    '## Capabilities\n- none\n\n## Open questions'
  );

  /** A profile as `lilcaddie standards init` leaves it: written, and approved by a person. */
  async function takeUpRulePacks(): Promise<void> {
    write(PROFILE, JSON.stringify({profile: 'internal'}));
    const session = openProject(root, {actor: 'cli:ada'});
    sessions.push(session);
    await session.engine.recordStandardsSignoff({
      kind: 'approve',
      subject: PROFILE,
      reason: 'It says what this project is.',
    });
  }

  it('fixes what the change owes at the end of its spec, and wants the capabilities listed', async () => {
    // Arrange
    await takeUpRulePacks();
    const run = engine();
    run.startRun(FLOW, {goal: 'Let users export their orders'});
    run.setOutput('slug', SLUG);
    run.setOutput('has_ui', false);
    doc('spec', SPEC);

    // Act
    const withoutTags = await refusal(run);
    doc('spec', TAGGED);
    await advanceTo(run, 'plan');
    const owed = await run.previewStandards({stage: 'resolve'});

    // Assert
    expect(withoutTags).toContain('has no "## Capabilities" section');
    expect(owed.obligations).toContain('secrets.not-in-source');
  });

  it('runs the checks itself in the check phase, and refuses a rule that fails', async () => {
    // Arrange
    await takeUpRulePacks();
    const run = engine();
    run.startRun(FLOW, {goal: 'Let users export their orders'});
    run.setOutput('slug', SLUG);
    run.setOutput('has_ui', false);
    doc('spec', TAGGED);
    await advanceTo(run, 'plan');
    doc('plan', plan(false));
    await advanceTo(run, 'tests');
    await advanceTo(run, 'build');
    built(run);
    write(
      'src/export.js',
      'export const rows = [1];\nexport const password = "an-obvious-fake";\n'
    );
    await advanceTo(run, 'review');
    reviewed(run, 'approve');
    await advanceTo(run, 'check');
    write('CLEAN', 'no findings\n');
    write('INTEGRATED', 'integration tests pass\n');

    // Act
    const said = await refusal(run);

    // Assert
    expect(said).toContain('secrets.not-in-source');
    expect(said).toContain('1 of 1 obligation(s) do not pass');
    expect(run.status().phase?.id).toBe('check');
  });
});
