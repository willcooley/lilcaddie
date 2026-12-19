import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {openProject, type RunEvidence} from '@lilcaddie/core';
import {ENV, parseId} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  standInSandbox,
  writeFixture,
} from '@lilcaddie/testing';

import {EXIT_ERROR, EXIT_OK, runCli} from './cli.js';
import {evidenceSummary} from './commands/pr.js';
import {
  PULL_REQUEST_HEAD,
  PULL_REQUEST_URL,
  failed,
  fakeGitHub,
  type FakeGitHub,
} from './testing/gh.js';
import {runIn, type CliResult} from './testing/run.js';

allowLongTests();

const MARKER = '<!-- lilcaddie:gate-evidence -->';
const NOON = '2026-01-10T12:00:00.000Z';
const REASON = 'The marker is quoted in a test fixture.';
const JUDGED = 'a'.repeat(40);
const LEDGER_HEAD = 'c'.repeat(64);
const MAX_SUMMARY_CHARS = 60_000;
/** One character that is two UTF-16 units, so a cut by units can fall between its halves. */
const FACE = '\u{1F600}';
/** A unit of such a pair without its other half: text that holds one is not well formed. */
const HALF_A_CHARACTER =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** Where the run was last judged, and so where a gate judged in that judging was. */
const AT_JUDGED_COMMIT = {head: JUDGED, dirty: false} as const;

const EVIDENCE: RunEvidence = {
  run: {
    id: parseId('run', 'r_mf3k2a1b9c'),
    loop: 'change',
    status: 'active',
    phase: 'review',
  },
  judged: {head: JUDGED, dirty: false},
  gates: [
    {
      phase: 'build',
      gate: 'no-todo',
      result: 'failed',
      message: 'Found the marker in src/a.ts, line 3.',
      judged: AT_JUDGED_COMMIT,
    },
    {
      phase: 'build',
      gate: 'has-readme',
      result: 'passed',
      message: 'README.md exists.',
      judged: AT_JUDGED_COMMIT,
    },
    {
      phase: 'check',
      gate: 'scan',
      result: 'could not be judged',
      message: 'The scanner is not installed.',
      judged: AT_JUDGED_COMMIT,
    },
  ],
  waivers: [
    {
      id: 'w_mf3k2a1b9c',
      gate: 'no-todo',
      covers: 'file src/legacy.ts',
      reason: REASON,
      by: 'mcp:claude',
      confirmedBy: 'cli:grace',
    },
  ],
  waiversLeftOut: 0,
  waiversNotInForce: 0,
  approvals: [{phase: 'review', by: 'Ada Lovelace', at: NOON, key: null}],
  approvalsLeftOut: 0,
  approvalAwaited: null,
  phasesNotPassed: ['accessibility', 'ship'],
  ledger: {seq: 42, hash: LEDGER_HEAD},
};

const AT_JUDGED = {
  number: 7,
  url: PULL_REQUEST_URL,
  headCommit: JUDGED,
  holdsJudged: true,
};
const MOVED_ON = {
  number: 7,
  url: PULL_REQUEST_URL,
  headCommit: PULL_REQUEST_HEAD,
  holdsJudged: true,
};

/** The lines of a summary that hold every one of the parts. */
function linesWith(summary: string, ...parts: string[]): string[] {
  return summary
    .split('\n')
    .filter(line => parts.every(part => line.includes(part)));
}

const says = (summary: string, pattern: RegExp): boolean =>
  summary.split('\n').some(line => pattern.test(line));

describe('the summary', () => {
  it('begins with the line that marks it as lilcaddie’s comment', () => {
    // Arrange: the evidence above.

    // Act
    const summary = evidenceSummary(EVIDENCE, null);

    // Assert
    expect(summary.split('\n')[0]).toBe(MARKER);
  });

  it.each([
    ['no-todo', 'build', 'failed'],
    ['has-readme', 'build', 'passed'],
    ['scan', 'check', 'could not be judged'],
  ])(
    'names the gate %s of phase %s with its last result, %s (AC-2)',
    (gate, phase, result) => {
      // Arrange: the evidence above.

      // Act
      const summary = evidenceSummary(EVIDENCE, null);

      // Assert
      expect(
        linesWith(summary, `\`${gate}\``, `\`${phase}\``, result)
      ).toHaveLength(1);
    }
  );

  it('gives what a gate that did not pass said, in a block nothing in it can close (AC-2)', () => {
    // Arrange
    const hostile = '```\n<img src=x onerror=alert(1)> [link](http://evil)';
    const evidence: RunEvidence = {
      ...EVIDENCE,
      gates: [
        {
          phase: 'build',
          gate: 'command:npm test | `x`',
          result: 'failed',
          message: hostile,
          judged: AT_JUDGED_COMMIT,
        },
      ],
    };

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(summary).toContain(`\`\`\`\`text\n${hostile}\n\`\`\`\``);
    expect(
      linesWith(summary, '`command:npm test    x `', '`build`', 'failed')
    ).toHaveLength(1);
  });

  it('states the judged commit by its full name (AC-3)', () => {
    // Arrange: the evidence above.

    // Act
    const summary = evidenceSummary(EVIDENCE, null);

    // Assert
    expect(summary).toContain(JUDGED);
    expect(says(summary, /judged commit.*not known/i)).toBe(false);
  });

  it('says the judged commit is not known where the record has none (AC-29)', () => {
    // Arrange
    const evidence: RunEvidence = {
      ...EVIDENCE,
      judged: {head: null, dirty: null},
    };

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(says(summary, /judged commit.*not known/i)).toBe(true);
  });

  it('says the tree held changes that were not committed when it was judged (AC-30)', () => {
    // Arrange
    const evidence: RunEvidence = {
      ...EVIDENCE,
      judged: {head: JUDGED, dirty: true},
    };

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(says(summary, /uncommitted|not committed/)).toBe(true);
  });

  it('says nothing of uncommitted changes where the tree held none (AC-30)', () => {
    // Arrange: the evidence above, judged with a clean tree.

    // Act
    const summary = evidenceSummary(EVIDENCE, null);

    // Assert
    expect(says(summary, /uncommitted|not committed/)).toBe(false);
  });

  it('lists a waiver in force: what it covers, its reason, who recorded it, who confirmed it (AC-4)', () => {
    // Arrange: the evidence above.

    // Act
    const summary = evidenceSummary(EVIDENCE, null);

    // Assert
    expect(summary).toContain('file src/legacy.ts');
    expect(summary).toContain(REASON);
    expect(summary).toContain('mcp:claude');
    expect(summary).toContain('cli:grace');
  });

  it('gives the count of the waivers that are not in force (AC-4)', () => {
    // Arrange
    const evidence: RunEvidence = {...EVIDENCE, waiversNotInForce: 3};

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(linesWith(summary, '3', 'not in force')).toHaveLength(1);
  });

  it('names who gave an approval, as a name as given where no key signed it (AC-5)', () => {
    // Arrange: the evidence above.

    // Act
    const summary = evidenceSummary(EVIDENCE, null);

    // Assert
    expect(linesWith(summary, 'Ada Lovelace', 'name as given')).toHaveLength(1);
    expect(summary.includes('signed with key')).toBe(false);
  });

  it('names the key where a key signed the approval (AC-5)', () => {
    // Arrange
    const evidence: RunEvidence = {
      ...EVIDENCE,
      approvals: [
        {phase: 'review', by: 'Ada Lovelace', at: NOON, key: 'ada-laptop'},
      ],
    };

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(
      linesWith(summary, 'Ada Lovelace', 'signed with key', 'ada-laptop')
    ).toHaveLength(1);
    expect(summary.includes('name as given')).toBe(false);
  });

  it('says an approval has not been given where one is still waited for, naming the phase (AC-6)', () => {
    // Arrange
    const evidence: RunEvidence = {
      ...EVIDENCE,
      approvals: [],
      approvalAwaited: 'review',
    };

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(linesWith(summary, 'review', 'has not been given')).toHaveLength(1);
  });

  it('does not say an approval has not been given where none is waited for (AC-6)', () => {
    // Arrange: the evidence above.

    // Act
    const summary = evidenceSummary(EVIDENCE, null);

    // Assert
    expect(summary.includes('has not been given')).toBe(false);
  });

  it('lists each phase the run has not passed (AC-7)', () => {
    // Arrange: the evidence above.

    // Act
    const summary = evidenceSummary(EVIDENCE, null);

    // Assert
    expect(summary).toContain('accessibility');
    expect(summary).toContain('ship');
    expect(says(summary, /phases.*not known/i)).toBe(false);
  });

  it('says the phases are not known where they can no longer be read (AC-7)', () => {
    // Arrange
    const evidence: RunEvidence = {...EVIDENCE, phasesNotPassed: null};

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(says(summary, /phases.*not known/i)).toBe(true);
  });

  it('says the run has passed every phase where none is left, as for a completed run (AC-7)', () => {
    // Arrange
    const evidence: RunEvidence = {...EVIDENCE, phasesNotPassed: []};

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(says(summary, /has passed every phase/)).toBe(true);
    expect(says(summary, /has not passed/)).toBe(false);
  });

  it('says no gate has been judged where the run has none, with no table of gates (AC-2)', () => {
    // Arrange
    const evidence: RunEvidence = {...EVIDENCE, gates: []};

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(says(summary, /^No gate of this run has been judged/)).toBe(true);
    expect(summary.includes('| Gate |')).toBe(false);
  });

  it('says nothing was set aside under a waiver in force where the gates used none (AC-4)', () => {
    // Arrange
    const evidence: RunEvidence = {...EVIDENCE, waivers: []};

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(says(summary, /set nothing aside under a waiver in force/)).toBe(
      true
    );
    expect(summary.includes('recorded by')).toBe(false);
  });

  it('says the run has received no approval where it has none (AC-5)', () => {
    // Arrange
    const evidence: RunEvidence = {...EVIDENCE, approvals: []};

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(says(summary, /^The run has received no approval/)).toBe(true);
    expect(summary.includes('approved by')).toBe(false);
  });

  it('gives the head hash of the ledger with its sequence number (AC-8)', () => {
    // Arrange: the evidence above.

    // Act
    const summary = evidenceSummary(EVIDENCE, null);

    // Assert
    expect(linesWith(summary, LEDGER_HEAD, '42')).toHaveLength(1);
  });

  it('says the evidence is for an earlier commit, naming both, where the head commit is not the judged commit (AC-15)', () => {
    // Arrange: the evidence above, and a pull request whose head has moved on.

    // Act
    const summary = evidenceSummary(EVIDENCE, MOVED_ON);

    // Assert
    expect(says(summary, /earlier commit/)).toBe(true);
    expect(summary).toContain(JUDGED);
    expect(summary).toContain(PULL_REQUEST_HEAD);
  });

  it('does not say so where the head commit is the judged commit (AC-15)', () => {
    // Arrange: the evidence above, and a pull request at the judged commit.

    // Act
    const summary = evidenceSummary(EVIDENCE, AT_JUDGED);

    // Assert
    expect(says(summary, /earlier commit/)).toBe(false);
  });

  it('says it is not known whether the evidence is of the head commit, and not that it is for an earlier one, where the judged commit is not known (AC-15, AC-29)', () => {
    // Arrange
    const evidence: RunEvidence = {
      ...EVIDENCE,
      judged: {head: null, dirty: null},
    };

    // Act
    const summary = evidenceSummary(evidence, MOVED_ON);

    // Assert
    expect(linesWith(summary, PULL_REQUEST_HEAD, 'not known')).toHaveLength(1);
    expect(says(summary, /earlier commit/)).toBe(false);
    expect(summary.includes('null')).toBe(false);
  });

  it('says the evidence is not of the pull request, and not that it is for an earlier commit, where its history does not hold the judged commit', () => {
    // Arrange
    const apart = {...MOVED_ON, holdsJudged: false};

    // Act
    const summary = evidenceSummary(EVIDENCE, apart);

    // Assert
    expect(says(summary, /not of this pull request/)).toBe(true);
    expect(says(summary, /earlier commit/)).toBe(false);
  });

  it('says it is not known whether the pull request holds the judged commit, where git could not tell', () => {
    // Arrange
    const unknown = {...MOVED_ON, holdsJudged: null};

    // Act
    const summary = evidenceSummary(EVIDENCE, unknown);

    // Assert
    expect(
      linesWith(summary, JUDGED, PULL_REQUEST_HEAD, 'not known')
    ).toHaveLength(1);
    expect(says(summary, /earlier commit/)).toBe(false);
  });

  it('gives each gate the commit it was last judged at, and says not every gate was judged at the judged commit', () => {
    // Arrange
    const earlier = 'd'.repeat(40);
    const evidence: RunEvidence = {
      ...EVIDENCE,
      gates: EVIDENCE.gates.map(gate =>
        gate.phase === 'build'
          ? {...gate, judged: {head: earlier, dirty: true}}
          : gate
      ),
    };

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(
      linesWith(summary, '`no-todo`', '`dddddddddddd`', 'uncommitted')
    ).toHaveLength(1);
    expect(linesWith(summary, '`scan`', '`aaaaaaaaaaaa`')).toHaveLength(1);
    expect(linesWith(summary, 'Not every gate', '2 gate(s)')).toHaveLength(1);
  });

  it('does not say that, where every gate was last judged at the judged commit', () => {
    // Arrange: the evidence above, every gate judged at the one commit.

    // Act
    const summary = evidenceSummary(EVIDENCE, null);

    // Assert
    expect(says(summary, /Not every gate/)).toBe(false);
  });

  it('replaces a value with the shape of a secret by a marker, wherever it is (AC-18)', () => {
    // Arrange
    const token = ['ghp', 'A'.repeat(36)].join('_');
    const evidence: RunEvidence = {
      ...EVIDENCE,
      gates: [
        {
          phase: 'build',
          gate: 'tests',
          result: 'failed',
          message: `The request was sent with ${token} and refused.`,
          judged: AT_JUDGED_COMMIT,
        },
      ],
      waivers: [
        {
          id: 'w_mf3k2a1b9c',
          gate: 'no-todo',
          covers: `file src/${token}.ts`,
          reason: `The fixture holds ${token} on purpose.`,
          by: 'mcp:claude',
          confirmedBy: 'cli:grace',
        },
      ],
      approvals: [{phase: 'review', by: `Ada ${token}`, at: NOON, key: null}],
      phasesNotPassed: [`ship ${token}`],
    };

    // Act
    const summary = evidenceSummary(evidence, MOVED_ON);

    // Assert
    expect(summary.includes(token)).toBe(false);
    expect(summary).toContain('[redacted:github-token]');
  });

  it('cuts what a failed gate said to 4,000 characters', () => {
    // Arrange
    const evidence: RunEvidence = {
      ...EVIDENCE,
      gates: [
        {
          phase: 'build',
          gate: 'tests',
          result: 'failed',
          message: 'x'.repeat(10_000),
          judged: AT_JUDGED_COMMIT,
        },
      ],
    };

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(summary.includes('x'.repeat(4_001))).toBe(false);
    expect(summary.includes('x'.repeat(3_000))).toBe(true);
  });

  it('leaves no entry out of a summary that fits (AC-22)', () => {
    // Arrange: the evidence above, which is far shorter than the limit.

    // Act
    const summary = evidenceSummary(EVIDENCE, null);

    // Assert
    expect(summary.length <= MAX_SUMMARY_CHARS).toBe(true);
    expect(summary.includes('left out')).toBe(false);
  });

  it('shortens its list of gates to keep to 60,000 characters, stating how many were left out (AC-22)', () => {
    // Arrange
    const total = 3_000;
    const evidence: RunEvidence = {
      ...EVIDENCE,
      gates: Array.from({length: total}, (_, index) => ({
        phase: 'build',
        gate: `gate-number-${index}-of-a-very-long-list`,
        result: 'passed' as const,
        message: 'It passed.',
        judged: AT_JUDGED_COMMIT,
      })),
    };

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    const kept = summary.match(/gate-number-\d+-of-a-very-long-list/g) ?? [];
    expect(summary.length <= MAX_SUMMARY_CHARS).toBe(true);
    expect(kept.length < total).toBe(true);
    expect(
      linesWith(summary, String(total - kept.length), 'left out')
    ).toHaveLength(1);
    expect(summary).toContain(LEDGER_HEAD);
  });

  it('shortens each list that is too long, stating for each how many entries were left out (AC-22)', () => {
    // Arrange
    const evidence: RunEvidence = {
      ...EVIDENCE,
      gates: Array.from({length: 2_000}, (_, index) => ({
        phase: 'build',
        gate: `gate-number-${index}-of-a-very-long-list`,
        result: 'passed' as const,
        message: 'It passed.',
        judged: AT_JUDGED_COMMIT,
      })),
      waivers: Array.from({length: 200}, (_, index) => ({
        id: `w_${index}`,
        gate: 'no-todo',
        covers: `file src/waived-file-number-${index}.ts`,
        reason: `${REASON} ${'It is kept for the record. '.repeat(15)}`,
        by: 'mcp:claude',
        confirmedBy: 'cli:grace',
      })),
    };

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    const gates = summary.match(/gate-number-\d+-of-a-very-long-list/g) ?? [];
    const waivers = summary.match(/waived-file-number-\d+\.ts/g) ?? [];
    expect(summary.length <= MAX_SUMMARY_CHARS).toBe(true);
    expect(gates.length + waivers.length < 2_200).toBe(true);
    for (const [kept, total] of [
      [gates.length, 2_000],
      [waivers.length, 200],
    ] as const) {
      const leftOut = total - kept;
      expect(
        leftOut === 0 ||
          linesWith(summary, String(leftOut), 'left out').length > 0
      ).toBe(true);
    }
  });

  it('says how many waivers in force the record held beyond those it was given to list (AC-4, AC-22)', () => {
    // Arrange
    const evidence: RunEvidence = {...EVIDENCE, waiversLeftOut: 5};

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(linesWith(summary, '5 more waiver(s) were left out')).toHaveLength(
      1
    );
    expect(summary).toContain('file src/legacy.ts');
  });

  it('says how many approvals the record held beyond those it was given to list (AC-5, AC-22)', () => {
    // Arrange
    const evidence: RunEvidence = {...EVIDENCE, approvalsLeftOut: 3};

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(linesWith(summary, '3 more approval(s) were left out')).toHaveLength(
      1
    );
    expect(linesWith(summary, 'Ada Lovelace', 'name as given')).toHaveLength(1);
  });

  it('adds the waivers it shortened away to those it was not given, in one count (AC-22)', () => {
    // Arrange
    const evidence: RunEvidence = {
      ...EVIDENCE,
      waivers: Array.from({length: 200}, (_, index) => ({
        id: `w_${index}`,
        gate: 'no-todo',
        covers: `file src/waived-file-number-${index}.ts`,
        reason: `${REASON} ${'It is kept for the record. '.repeat(30)}`,
        by: 'mcp:claude',
        confirmedBy: 'cli:grace',
      })),
      waiversLeftOut: 7,
    };

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    const listed = summary.match(/waived-file-number-\d+\.ts/g) ?? [];
    expect(summary.length <= MAX_SUMMARY_CHARS).toBe(true);
    expect(listed.length < 200).toBe(true);
    expect(
      linesWith(
        summary,
        `${200 - listed.length + 7} more waiver(s) were left out`
      )
    ).toHaveLength(1);
  });

  // A name or a message made of two-unit characters is cut between the halves of one, whichever unit the cut falls on: one of the two starts does it.
  it.each([
    ['from its first unit', ''],
    ['from its second unit', 'x'],
  ])(
    'holds no half of a character where a name of two-unit characters %s is cut',
    (_where, before) => {
      // Arrange
      const evidence: RunEvidence = {
        ...EVIDENCE,
        approvals: [
          {
            phase: 'review',
            by: `${before}${FACE.repeat(150)}`,
            at: NOON,
            key: null,
          },
        ],
      };

      // Act
      const summary = evidenceSummary(evidence, null);

      // Assert
      expect(HALF_A_CHARACTER.test(summary)).toBe(false);
      expect(summary.includes(FACE.repeat(90))).toBe(true);
      expect(summary.includes(FACE.repeat(101))).toBe(false);
    }
  );

  it.each([
    ['from its first unit', ''],
    ['from its second unit', 'x'],
  ])(
    'holds no half of a character where what a gate said, in two-unit characters %s, is cut',
    (_where, before) => {
      // Arrange
      const evidence: RunEvidence = {
        ...EVIDENCE,
        gates: [
          {
            phase: 'build',
            gate: 'no-todo',
            result: 'failed',
            message: `${before}${FACE.repeat(3_000)}`,
            judged: AT_JUDGED_COMMIT,
          },
        ],
      };

      // Act
      const summary = evidenceSummary(evidence, null);

      // Assert
      expect(HALF_A_CHARACTER.test(summary)).toBe(false);
      expect(summary.includes(FACE.repeat(1_900))).toBe(true);
      expect(summary.includes(FACE.repeat(2_001))).toBe(false);
    }
  );

  it('keeps to 60,000 characters where what the gates said is in two-unit characters (AC-22)', () => {
    // Arrange
    const evidence: RunEvidence = {
      ...EVIDENCE,
      gates: Array.from({length: 400}, (_, index) => ({
        phase: 'build',
        gate: `gate-number-${index}`,
        result: 'failed' as const,
        message: `x${FACE.repeat(3_000)}`,
        judged: AT_JUDGED_COMMIT,
      })),
    };

    // Act
    const summary = evidenceSummary(evidence, null);

    // Assert
    expect(summary.length <= MAX_SUMMARY_CHARS).toBe(true);
    expect(HALF_A_CHARACTER.test(summary)).toBe(false);
    expect(linesWith(summary, 'gate(s)', 'left out')).toHaveLength(1);
  });
});

let root: string;

function git(...args: string[]): string {
  return execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}
  ).trim();
}

const lilcaddie = (...argv: string[]): Promise<CliResult> => runIn(root, argv);

/** Runs a command as a person at a terminal, with the stand-in for `gh` in place of the program. */
async function withGh(
  github: FakeGitHub,
  ...argv: string[]
): Promise<CliResult> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, {
    cwd: root,
    out: line => out.push(line),
    err: line => err.push(line),
    attended: true,
    trustsDefinitions: true,
    gh: github.run,
  });
  return {code, out: out.join('\n'), err: err.join('\n')};
}

interface Kept {
  readonly run: string | null;
  readonly payload: Readonly<Record<string, unknown>>;
}

/** What the record says was posted. */
function posted(): Kept[] {
  const session = openProject(root);
  try {
    return session.engine
      .queryLedger({kind: 'pr.commented', limit: 10})
      .events.map(event => ({run: event.runId, payload: event.payload}));
  } finally {
    session.close();
  }
}

interface Standing {
  readonly id: string;
  readonly phase: string;
  readonly attempt: number;
  readonly status: string;
  readonly results: readonly unknown[];
}

function standing(): Standing {
  const session = openProject(root);
  try {
    const run = session.engine.status().run;
    if (run === null) throw new Error('No run is live.');
    return {
      id: run.id,
      phase: run.phase,
      attempt: run.attempt,
      status: run.status,
      results: session.engine.gateHistory(run.id),
    };
  } finally {
    session.close();
  }
}

/** A run of `change` judged at the checkout's commit, approved by a person, waiting in `review`. Gives that commit. */
async function reviewedRun(): Promise<string> {
  await lilcaddie('start', 'change', '--goal', 'Change it');
  await lilcaddie('advance');
  await lilcaddie('approve', '--by', 'Ada Lovelace');
  const now = standing();
  if (now.phase !== 'review') throw new Error(now.phase);
  return git('rev-parse', 'HEAD');
}

describe('lilcaddie pr evidence', () => {
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-cli-pr-'));
    clearLilCaddieEnv();
    vi.stubEnv(ENV.now, NOON);
    git('init', '-q', '-b', 'main');
    writeFixture(root, '.lilcaddie/loops/change.json', {
      name: 'change',
      phases: [
        {
          id: 'build',
          gates: [
            {
              id: 'no-todo',
              type: 'grep',
              path: 'src/**',
              pattern: 'TODO',
              absent: true,
            },
            {id: 'has-readme', type: 'file', path: 'README.md'},
          ],
        },
        {id: 'review', gates: [{id: 'signed-off', type: 'approval'}]},
        {id: 'ship'},
      ],
    });
    writeFixture(root, '.gitignore', '.lilcaddie/state/\n');
    writeFixture(root, 'README.md', '# Read me\n');
    writeFixture(root, 'src/a.txt', 'fine\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    git('checkout', '-q', '-b', 'change');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(root, {recursive: true, force: true});
  });

  it('is listed with its usage', async () => {
    // Arrange: the project of beforeEach.

    // Act
    const result = await lilcaddie('pr', 'evidence', '--help');

    // Assert
    expect(result.out).toContain(
      'lilcaddie pr evidence [--run <run-id>] [--post]'
    );
  });

  it('prints the summary and sends nothing to GitHub when posting is not asked for (AC-17)', async () => {
    // Arrange
    const head = await reviewedRun();
    const github = fakeGitHub();

    // Act
    const result = await withGh(github, 'pr', 'evidence');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.out.split('\n')[0]).toBe(MARKER);
    expect(result.out).toContain(head);
    expect(result.out).toContain('Ada Lovelace');
    expect(github.calls).toEqual([]);
    expect(posted()).toEqual([]);
  });

  it('prints the summary as JSON of its own kind', async () => {
    // Arrange
    await reviewedRun();
    const github = fakeGitHub();

    // Act
    const result = await withGh(github, 'pr', 'evidence', '--json');

    // Assert
    const printed: unknown = JSON.parse(result.out);
    expect(printed).toMatchObject({schema: 'lilcaddie.pr-evidence/1'});
    expect(github.calls).toEqual([]);
  });

  it('answers as JSON, when posting is not asked for, with the run, no pull request, no comment and the summary it prints (AC-17)', async () => {
    // Arrange
    await reviewedRun();
    const github = fakeGitHub();
    const run = standing().id;
    const session = openProject(root);
    let summary: string;
    try {
      summary = evidenceSummary(session.engine.runEvidence(), null);
    } finally {
      session.close();
    }

    // Act
    const result = await withGh(github, 'pr', 'evidence', '--json');

    // Assert
    const printed: unknown = JSON.parse(result.out);
    expect(summary.split('\n')[0]).toBe(MARKER);
    expect(printed).toEqual({
      schema: 'lilcaddie.pr-evidence/1',
      run,
      pullRequest: null,
      posted: null,
      summary: {untrusted: true, text: summary},
    });
    expect(github.calls).toEqual([]);
  });

  it('posts one comment holding the summary on the open pull request of the branch (AC-1)', async () => {
    // Arrange
    const head = await reviewedRun();
    const github = fakeGitHub({head});

    // Act
    const result = await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(github.comments.map(comment => [comment.id, comment.login])).toEqual(
      [[9001, 'ada']]
    );
    const body = github.comments[0]?.body ?? '';
    expect(body.split('\n')[0]).toBe(MARKER);
    expect(body).toContain(head);
    expect(body).toContain('`has-readme`');
    expect(result.out).toContain(PULL_REQUEST_URL);
  });

  it('keeps in the run’s record that evidence was posted, naming the pull request with the judged commit (AC-23)', async () => {
    // Arrange
    const head = await reviewedRun();
    const github = fakeGitHub({head});
    const run = standing().id;

    // Act
    await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    const kept = posted();
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({
      run,
      payload: {
        pullRequest: 7,
        url: PULL_REQUEST_URL,
        commentId: 9001,
        replaced: false,
        judgedCommit: head,
        headCommit: head,
      },
    });
    expect(github.comments[0]?.body).toContain(
      String(kept[0]?.payload['ledgerHead'])
    );
  });

  it('replaces the text of its comment when evidence is posted again, leaving exactly one (AC-9, AC-10)', async () => {
    // Arrange
    const head = await reviewedRun();
    const github = fakeGitHub({head});
    await withGh(github, 'pr', 'evidence', '--post');
    const first = github.comments[0]?.body ?? '';

    // Act
    const result = await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(github.comments.map(comment => comment.id)).toEqual([9001]);
    expect(github.comments[0]?.body === first).toBe(false);
    expect(posted().map(kept => kept.payload['replaced'])).toEqual([
      false,
      true,
    ]);
  });

  it('says the evidence is for an earlier commit where the pull request has moved on (AC-15)', async () => {
    // Arrange
    const head = await reviewedRun();
    git('commit', '-q', '--allow-empty', '-m', 'later');
    const later = git('rev-parse', 'HEAD');
    const github = fakeGitHub({head: later});

    // Act
    await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    const body = github.comments[0]?.body ?? '';
    expect(says(body, /earlier commit/)).toBe(true);
    expect(body).toContain(head);
    expect(body).toContain(later);
    expect(posted()[0]?.payload).toMatchObject({
      judgedCommit: head,
      headCommit: later,
    });
  });

  it('posts nothing for a run judged at a commit the pull request does not hold, where no run was named', async () => {
    // Arrange
    const judged = await reviewedRun();
    git('checkout', '-q', '--orphan', 'elsewhere');
    git('commit', '-q', '--allow-empty', '-m', 'unrelated');
    const unrelated = git('rev-parse', 'HEAD');
    const github = fakeGitHub({head: unrelated});

    // Act
    const result = await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain(judged);
    expect(result.err).toContain('--run <run-id>');
    expect(github.writes()).toEqual([]);
    expect(posted()).toEqual([]);
  });

  it('posts a run named for it, saying its commit is not in the pull request’s history', async () => {
    // Arrange
    await reviewedRun();
    const run = standing().id;
    git('checkout', '-q', '--orphan', 'elsewhere');
    git('commit', '-q', '--allow-empty', '-m', 'unrelated');
    const github = fakeGitHub({head: git('rev-parse', 'HEAD')});

    // Act
    const result = await withGh(
      github,
      'pr',
      'evidence',
      '--run',
      run,
      '--post'
    );

    // Assert
    const body = github.comments[0]?.body ?? '';
    expect(result.code).toBe(EXIT_OK);
    expect(says(body, /not of this pull request/)).toBe(true);
    expect(says(body, /earlier commit/)).toBe(false);
  });

  it('says it is not known whether the pull request holds the judged commit, where git here lacks the head commit', async () => {
    // Arrange
    await reviewedRun();
    const github = fakeGitHub({head: PULL_REQUEST_HEAD});

    // Act
    const result = await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    const body = github.comments[0]?.body ?? '';
    expect(result.code).toBe(EXIT_OK);
    expect(linesWith(body, PULL_REQUEST_HEAD, 'not known')).toHaveLength(1);
    expect(says(body, /earlier commit/)).toBe(false);
  });

  it('refuses to post from inside the sandbox, saying how to post the printed summary, and sends nothing', async () => {
    // Arrange
    await reviewedRun();
    const github = fakeGitHub();
    standInSandbox();
    vi.stubEnv(ENV.sandboxHuman, '1');

    // Act
    const result = await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('sandbox');
    expect(result.err).toContain('gh pr comment --body-file');
    expect(github.calls).toEqual([]);
    expect(posted()).toEqual([]);
  });

  it('warns how many further comments of its own the pull request carries, and replaces the oldest (AC-10)', async () => {
    // Arrange
    const head = await reviewedRun();
    const oldest = {id: 101, login: 'ada', body: `${MARKER}\nAn earlier one.`};
    const later = {id: 102, login: 'ada', body: `${MARKER}\nA later one.`};
    const github = fakeGitHub({head, comments: [oldest, later]});

    // Act
    const result = await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.err).toContain(
      'this pull request carries 1 more comment(s) of lilcaddie’s'
    );
    expect(github.comments.map(comment => comment.id)).toEqual([101, 102]);
    expect(github.comments[0]?.body).toContain(head);
    expect(github.comments[1]).toEqual(later);
  });

  it('warns of nothing where the pull request carries one comment of its own (AC-10)', async () => {
    // Arrange
    const head = await reviewedRun();
    const only = {id: 101, login: 'ada', body: `${MARKER}\nAn earlier one.`};
    const github = fakeGitHub({head, comments: [only]});

    // Act
    const result = await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    expect(result.code).toBe(EXIT_OK);
    expect(result.err).toBe('');
    expect(github.comments.map(comment => comment.id)).toEqual([101]);
  });

  it('answers a post asked for as JSON with the pull request, the comment and the summary it sent', async () => {
    // Arrange
    const head = await reviewedRun();
    const github = fakeGitHub({head});
    const run = standing().id;

    // Act
    const result = await withGh(github, 'pr', 'evidence', '--post', '--json');

    // Assert
    const printed: unknown = JSON.parse(result.out);
    expect(printed).toEqual({
      schema: 'lilcaddie.pr-evidence/1',
      run,
      pullRequest: {number: 7, url: PULL_REQUEST_URL, headCommit: head},
      posted: {
        commentId: 9001,
        url: `${PULL_REQUEST_URL}#issuecomment-9001`,
        replaced: false,
        extra: 0,
      },
      summary: {untrusted: true, text: github.comments[0]?.body},
    });
  });

  it('says the comment is on the pull request, with its address and why it was not recorded, and exits 1 where recording fails after posting (AC-20)', async () => {
    // Arrange: the clock breaks once the comment is sent, which stands in for a record that cannot be written.
    const head = await reviewedRun();
    const github = fakeGitHub({
      head,
      answer: call => {
        if (call.input !== undefined) vi.stubEnv(ENV.now, 'not a time');
        return undefined;
      },
    });

    // Act
    const result = await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    vi.stubEnv(ENV.now, NOON);
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain(
      `The comment is on the pull request (${PULL_REQUEST_URL}#issuecomment-9001)`
    );
    expect(result.err).toContain('which is not a timestamp');
    expect(github.comments.map(comment => comment.id)).toEqual([9001]);
    expect(posted()).toEqual([]);
  });

  it('sets no status on any commit when the comment is posted (AC-16)', async () => {
    // Arrange
    const head = await reviewedRun();
    const github = fakeGitHub({head});

    // Act
    await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    expect(github.comments).toHaveLength(1);
    expect(github.statuses).toEqual([]);
    expect(
      github.calls.filter(call =>
        call.args.some(arg => arg.includes('statuses'))
      )
    ).toEqual([]);
  });

  it('leaves the run’s phase, its attempts and its gate results unchanged (AC-25)', async () => {
    // Arrange
    const head = await reviewedRun();
    const github = fakeGitHub({head});
    const before = standing();

    // Act
    await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    expect(github.comments).toHaveLength(1);
    expect(standing()).toEqual(before);
  });

  it.each(['none', 'CLOSED'] as const)(
    'posts nothing, says no open pull request was found and exits 1 where the pull request is %s (AC-19)',
    async pullRequest => {
      // Arrange
      await reviewedRun();
      const github = fakeGitHub({pullRequest});

      // Act
      const result = await withGh(github, 'pr', 'evidence', '--post');

      // Assert
      expect(result.code).toBe(EXIT_ERROR);
      expect(result.err).toMatch(/[Nn]o open pull request was found/);
      expect(github.writes()).toEqual([]);
      expect(posted()).toEqual([]);
    }
  );

  it('says what failed and what to do, exits 1 and keeps nothing where GitHub refuses the comment (AC-20, AC-24)', async () => {
    // Arrange
    await reviewedRun();
    const github = fakeGitHub({
      answer: call =>
        call.input === undefined
          ? undefined
          : failed(1, 'gh: Resource not accessible by integration (HTTP 403)'),
    });

    // Act
    const result = await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain(
      'Resource not accessible by integration (HTTP 403)'
    );
    expect(github.comments).toEqual([]);
    expect(posted()).toEqual([]);
  });

  it('says how to sign in, exits 1 and keeps nothing where gh is not signed in (AC-20, AC-24)', async () => {
    // Arrange
    await reviewedRun();
    const github = fakeGitHub({
      answer: () => failed(4, 'To get started with GitHub CLI, please run'),
    });

    // Act
    const result = await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('gh auth login');
    expect(github.writes()).toEqual([]);
    expect(posted()).toEqual([]);
  });

  it.each<[string[]]>([[[]], [['--post']]])(
    'posts nothing, says there is no run to report and exits 1 where the record holds no run (AC-21) %j',
    async flags => {
      // Arrange
      const github = fakeGitHub();

      // Act
      const result = await withGh(github, 'pr', 'evidence', ...flags);

      // Assert
      expect(result.code).toBe(EXIT_ERROR);
      expect(result.err).toContain('no run to report');
      expect(github.calls).toEqual([]);
    }
  );

  it('posts nothing for a run the record does not hold, naming it', async () => {
    // Arrange
    await reviewedRun();
    const github = fakeGitHub();

    // Act
    const result = await withGh(
      github,
      'pr',
      'evidence',
      '--run',
      'r_mf3k2a1b9c',
      '--post'
    );

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toContain('r_mf3k2a1b9c');
    expect(github.calls).toEqual([]);
  });

  it('refuses an agent’s process that asks for the comment, saying a person or a CI job must ask, and sends nothing (AC-26)', async () => {
    // Arrange
    await reviewedRun();
    const github = fakeGitHub();
    vi.stubEnv('CLAUDECODE', '1');

    // Act
    const result = await withGh(github, 'pr', 'evidence', '--post');

    // Assert
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.err).toMatch(/a person or a CI job/);
    expect(github.calls).toEqual([]);
    expect(posted()).toEqual([]);
  });
});
