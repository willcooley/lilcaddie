import {execFileSync} from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {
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

allowLongTests();

const PROFILE = '.lilcaddie/standards/profile.json';
const SLUG = 'plus-sign-login';
const SECRET_RULE = 'secrets.not-in-source';
const SECRET = 'export const password = "an-obvious-fake";\n';

/**
 * Where each flow that changes an application's code fixes what the work owes, where it runs the checks, and the
 * document whose Capabilities section says what the work touches.
 */
const HELD: Readonly<
  Record<
    string,
    {
      readonly doc: string;
      readonly resolve: readonly string[];
      readonly enforce: string;
      readonly told: readonly string[];
    }
  >
> = {
  feature: {
    doc: 'docs/features/{{outputs.slug}}/spec.md',
    resolve: ['spec', 'architecture'],
    enforce: 'verify',
    told: [
      'plan',
      'architecture',
      'plan-audit',
      'tests',
      'implement',
      'verify',
    ],
  },
  task: {
    doc: 'docs/tasks/{{outputs.slug}}/spec.md',
    resolve: ['spec'],
    enforce: 'check',
    told: ['plan', 'tests', 'build', 'check'],
  },
  quick: {
    doc: 'docs/changes/{{outputs.slug}}/change.md',
    resolve: ['plan'],
    enforce: 'check',
    told: ['build', 'check'],
  },
  bug: {
    doc: 'docs/bugs/{{outputs.slug}}/root-cause.md',
    resolve: ['root-cause'],
    enforce: 'verify',
    told: ['plan', 'fix', 'verify'],
  },
  migration: {
    doc: 'docs/migrations/{{outputs.slug}}/scope.md',
    resolve: ['scope', 'plan'],
    enforce: 'verify',
    told: ['plan', 'plan-audit', 'migrate', 'verify'],
  },
  'tech-debt': {
    doc: 'docs/debt/{{outputs.slug}}/scope.md',
    resolve: ['scope', 'plan'],
    enforce: 'verify',
    told: ['plan', 'plan-audit', 'refactor', 'verify'],
  },
  incident: {
    doc: 'docs/incidents/{{outputs.slug}}/root-cause.md',
    resolve: ['root-cause'],
    enforce: 'verify',
    told: ['fix', 'verify'],
  },
  security: {
    doc: 'docs/security/{{outputs.slug}}/scope.md',
    resolve: ['scope'],
    enforce: 'rescan',
    told: ['scan', 'plan', 'tests', 'fix', 'rescan'],
  },
};

let root: string;
const sessions: OpenProject[] = [];

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};

function git(...args: string[]): void {
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
    {cwd: root, stdio: 'ignore'}
  );
}

function open(actor?: string): Engine {
  const session = openProject(root, actor === undefined ? {} : {actor});
  sessions.push(session);
  return session.engine;
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-held-'));
  clearLilCaddieEnv();
  fs.mkdirSync(path.join(root, '.lilcaddie'));
});

afterEach(() => {
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

describe('the flows that change an application’s code', () => {
  it('fix what the work owes in the document that tags it and check it before it ships, and no other flow does', () => {
    // Arrange
    const flows = listFlows().map(flow => flow.manifest.name);
    for (const name of flows) installFlow(root, findFlow(name, root));
    const loops = loadProject(root).loops;

    // Act
    const found = Object.fromEntries(
      flows.flatMap(name => {
        const gates = (loops.get(name)?.phases ?? []).flatMap(phase =>
          phase.gates.flatMap(gate =>
            gate.type === 'standards' &&
            (gate.stage === 'resolve' || gate.stage === 'enforce')
              ? [{phase: phase.id, ...gate}]
              : []
          )
        );
        const at = (stage: string): string[] =>
          gates.filter(gate => gate.stage === stage).map(gate => gate.phase);
        return gates.length === 0
          ? []
          : [
              [
                name,
                {
                  docs: [...new Set(gates.map(gate => gate.spec))],
                  resolve: at('resolve'),
                  enforce: at('enforce'),
                  mustBeSetUp: gates.some(gate => gate.requireSetup),
                },
              ],
            ];
      })
    );

    // Assert
    expect(found).toEqual(
      Object.fromEntries(
        Object.entries(HELD).map(([name, one]) => [
          name,
          {
            docs: [one.doc],
            resolve: one.resolve,
            enforce: [one.enforce],
            mustBeSetUp: false,
          },
        ])
      )
    );
  });

  it.each(Object.keys(HELD))(
    'the %s flow tells the agent to tag what the work touches, and to read what it owes',
    name => {
      // Arrange
      const held = HELD[name];
      installFlow(root, findFlow(name, root));
      const skills = (loadProject(root).loops.get(name)?.phases ?? []).map(
        phase => ({
          id: phase.id,
          text: fs.readFileSync(
            path.join(
              root,
              `.lilcaddie/skills/lilcaddie-${name}-${phase.id}/SKILL.md`
            ),
            'utf8'
          ),
        })
      );

      // Act
      const tags = skills.find(skill => skill.id === held?.resolve[0])?.text;
      const told = skills
        .filter(skill =>
          /`standards_obligations`|`lilcaddie standards check`/.test(skill.text)
        )
        .map(skill => skill.id);

      // Assert
      expect(tags).toContain('Under "Capabilities", list each capability');
      expect(told).toEqual(held?.told);
    }
  );

  it.each(['quick', 'bug', 'migration', 'tech-debt', 'incident'])(
    'the %s flow has the agent report a rule that failed before the work began, and not widen the work to fix it',
    name => {
      // Arrange
      installFlow(root, findFlow(name, root));
      const before = {
        quick: 'build',
        incident: 'fix',
      } as Readonly<Record<string, string>>;

      // Act
      const skill = fs.readFileSync(
        path.join(
          root,
          `.lilcaddie/skills/lilcaddie-${name}-${before[name] ?? 'plan'}/SKILL.md`
        ),
        'utf8'
      );

      // Assert
      expect(skill).toContain('before any code is changed');
      expect(skill).toContain('You MUST NOT widen this work to fix it.');
    }
  );
});

describe('the quick flow, in a project that has taken up rule packs', () => {
  const change = (capabilities: string): string =>
    [
      '## What changes',
      'Emails with a plus sign log in. src/login.js.',
      '',
      '## Why',
      'People who use plus addressing cannot sign in.',
      '',
      '## Done when',
      '- AC-1 a+b@example.com logs in.',
      '',
      capabilities,
    ].join('\n');
  const TAGGED = change('## Capabilities\n- none\n');

  /** An approved profile, as `lilcaddie standards init` leaves it, over a committed project. */
  async function project(source: string): Promise<void> {
    installFlow(root, findFlow('quick', root), {
      variables: {
        test_command: printFile('GREEN'),
        test_report: '',
        sast_command: printFile('CLEAN'),
        sca_command: printFile('CLEAN'),
        secrets_command: printFile('CLEAN'),
      },
    });
    write('.gitignore', '.lilcaddie/state/\n');
    write('src/login.js', source);
    write(PROFILE, JSON.stringify({profile: 'internal'}));
    git('init', '-q', '-b', 'main');
    git('add', '.');
    git('commit', '-q', '-m', 'base');
    await open('cli:ada').recordStandardsSignoff({
      kind: 'approve',
      subject: PROFILE,
      reason: 'It says what this project is.',
    });
  }

  async function refusal(run: Engine): Promise<string> {
    const advanced = await run.advance();
    return advanced.outcome === 'concurrent' ||
      advanced.outcome === 'not-active'
      ? advanced.outcome
      : advanced.results
          .filter(result => !result.pass)
          .map(result => result.message)
          .join(' | ');
  }

  function started(): Engine {
    const run = open();
    run.startRun('quick', {goal: 'Emails with a plus sign cannot log in'});
    run.setOutput('slug', SLUG);
    return run;
  }

  async function toCheck(run: Engine): Promise<void> {
    write(`docs/changes/${SLUG}/change.md`, TAGGED);
    expect((await run.advance()).outcome).toBe('advanced');
    write('src/login.test.js', 'test("AC-1", () => {});\n');
    write('GREEN', 'tests pass\n');
    expect((await run.advance()).outcome).toBe('advanced');
    expect(run.status().phase?.id).toBe('check');
    write('CLEAN', 'no findings\n');
    run.addEvidence({kind: 'checked', summary: 'Read the diff of login.js.'});
  }

  it('wants the page to say what the change touches', async () => {
    // Arrange
    await project('export const login = () => false;\n');
    const run = started();
    write(`docs/changes/${SLUG}/change.md`, change(''));

    // Act
    const said = await refusal(run);

    // Assert
    expect(said).toContain('has no "## Capabilities" section');
    expect(run.status().phase?.id).toBe('plan');
  });

  it('refuses a change that breaks a rule, and passes it once the rule holds', async () => {
    // Arrange
    await project('export const login = () => false;\n');
    const run = started();
    await toCheck(run);
    write('src/login.js', SECRET);

    // Act
    const broken = await refusal(run);
    write('src/login.js', 'export const login = () => true;\n');
    const mended = await run.advance();

    // Assert
    expect(broken).toContain(SECRET_RULE);
    expect(mended.outcome).toBe('advanced');
    expect(run.status().phase?.id).toBe('ship');
  });

  it('is held up by a rule that failed before it began, until a person sets that rule aside for the run', async () => {
    // Arrange
    await project(SECRET);
    const run = started();
    await toCheck(run);

    // Act
    const before = await refusal(run);
    await open('cli:ada').recordStandardsSignoff({
      kind: 'not-applicable',
      subject: SECRET_RULE,
      reason: 'It has a run of its own.',
      runId: run.status().run?.id,
    });
    const after = await run.advance();

    // Assert
    expect(before).toContain(SECRET_RULE);
    expect(after.outcome).toBe('advanced');
    expect(run.status().phase?.id).toBe('ship');
  });
});
