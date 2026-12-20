import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {desc, eq} from 'drizzle-orm';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {z} from 'zod';

import {
  ENV,
  canonicalJson,
  isLilCaddieError,
  type RunId,
} from '@lilcaddie/shared';
import {
  allowLongTests,
  clearLilCaddieEnv,
  exitWith,
  thrownBy,
  writeFixture,
} from '@lilcaddie/testing';

import {
  parseArtifactTemplate,
  type ArtifactTemplate,
} from '../artifact/artifact.js';
import * as core from '../index.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import {
  GATE_BASES,
  type GateOutcome,
  type GateRegistry,
} from '../loop/gates.js';
import {DEFAULT_POLICY, type Policy} from '../loop/policy.js';
import {queryEvents} from '../store/ledger.js';
import {breakGlass, events, gateResults} from '../store/schema.js';
import {openStore, type Store} from '../store/store.js';
import {Engine, type Invariants} from './engine.js';
import {
  checksResidue,
  runExceptions,
  runResidueLines,
  runResidueShown,
  type RunResidue,
  type RunResidueEntry,
} from './residue.js';

allowLongTests();

const NOON = '2026-01-10T12:00:00.000Z';
const HALF_PAST = '2026-01-10T12:30:00.000Z';
const REASON = 'The marker is quoted in a test fixture.';
const GLASS_REASON = 'Rotating the secret is the point of this run.';
const ESCAPE = String.fromCodePoint(27);
const PROTECTED: Invariants = {protect: ['.env']};

let root: string;
let store: Store;
let verdicts: Record<string, GateOutcome>;

const registry: GateRegistry = {
  scripted: (_, gate) =>
    verdicts[String(gate.options['name'])] ?? {
      pass: true,
      message: 'Passed, and said nothing of what it stood on.',
    },
};

const scripted = (name: string, extra: Record<string, unknown> = {}) => ({
  type: 'custom',
  name: 'scripted',
  id: name,
  options: {name},
  ...extra,
});

const NO_TODO = {
  id: 'no-todo',
  type: 'grep',
  path: 'src/**',
  pattern: 'TODO',
  absent: true,
};

/** One phase with a grep gate a waiver can cover, then a phase with nothing to judge. */
const WAIVED = {
  name: 'waived',
  phases: [
    {id: 'first', gates: [NO_TODO]},
    {id: 'second', artifacts: ['report']},
  ],
};

/** One phase whose gates say what they are scripted to, then the phase that renders the report. */
const CLAIMS = {
  name: 'claims',
  phases: [
    {
      id: 'do',
      gates: [
        scripted('told'),
        scripted('ran'),
        scripted('read'),
        scripted('loose', {mode: 'observe'}),
      ],
    },
    {id: 'end', artifacts: ['report']},
  ],
};

/** A command that prints 20,000 characters on one line and exits 0, on any shell. */
const LOUD = `node -e "process.stdout.write('x'.repeat(20000))"`;

/** One phase whose command gate prints more than a gate result's evidence can keep whole, then the report. */
const LONG = {
  name: 'long',
  phases: [
    {id: 'do', gates: [{id: 'loud', type: 'command', run: LOUD}]},
    {id: 'end', artifacts: ['report']},
  ],
};

/** One phase whose one scripted gate a waiver can set aside, then the report. */
const CUT = {
  name: 'cut',
  phases: [
    {id: 'do', gates: [scripted('wide')]},
    {id: 'end', artifacts: ['report']},
  ],
};

/** One phase whose gates state bases outside the five, beside the five, then the report. */
const STATED = {
  name: 'stated',
  phases: [
    {
      id: 'do',
      gates: [
        scripted('said-report'),
        scripted('said-command'),
        scripted('said-hearsay'),
        scripted('said-not-judged'),
        scripted('said-reported'),
        scripted('said-exit-code'),
        scripted('said-files'),
        scripted('said-observed'),
        scripted('said-approval'),
      ],
    },
    {id: 'end', artifacts: ['report']},
  ],
};

/** One phase with a command gate, a scripted gate and an output, as a run recorded before gates stated a basis. */
const OLD = {
  name: 'old',
  phases: [
    {
      id: 'do',
      gates: [
        {id: 'tests', type: 'command', run: exitWith(0)},
        scripted('mine'),
      ],
      outputs: {kind: {enum: ['bug', 'feature']}},
    },
    {id: 'end', artifacts: ['report']},
  ],
};

const REPORT = {
  name: 'report',
  output: 'docs/report.md',
  body: [
    '{{#each phases}}{{#each gates}}{{gate}}: {{basis}}{{#if enforced}}{{else}} (not enforced){{/if}}',
    '{{/each}}{{/each}}Exceptions: {{#if exceptions.none}}None{{else}}some{{/if}}',
    '',
  ].join('\n'),
};

interface EngineExtras {
  readonly invariants?: Invariants;
  readonly policy?: Policy;
}

function engineAs(actor: string, extras: EngineExtras = {}): Engine {
  const loops = new Map<string, Loop>();
  for (const definition of [WAIVED, CLAIMS, LONG, CUT, STATED, OLD]) {
    const loop = parseLoop(definition, 'test');
    loops.set(loop.name, loop);
  }
  const template = parseArtifactTemplate(REPORT, 'test');
  return new Engine({
    store,
    root,
    loops,
    artifacts: new Map<string, ArtifactTemplate>([[template.name, template]]),
    gates: registry,
    actor,
    invariants: extras.invariants,
    policy: extras.policy,
  });
}

const agent = (extras: EngineExtras = {}): Engine =>
  engineAs('mcp:claude', extras);
const person = (extras: EngineExtras = {}): Engine =>
  engineAs('cli:ada', extras);

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};

const ofType = (
  residue: RunResidue,
  type: RunResidueEntry['type']
): RunResidueEntry[] => residue.entries.filter(entry => entry.type === type);

const typesOf = (residue: RunResidue): string[] =>
  residue.entries.map(entry => entry.type);

/** What the report was last rendered from, as its event keeps it. */
function renderedData(): Record<string, unknown> {
  const data = queryEvents(store.db, {
    kind: 'artifact.rendered',
    limit: 200,
  }).events.at(-1)?.payload['data'];
  if (typeof data !== 'object' || data === null) {
    throw new Error('no report was rendered');
  }
  return {...data};
}

const reportText = (): string =>
  fs.readFileSync(path.join(root, 'docs/report.md'), 'utf8');

/** A run of `claims` whose first phase passed on what each gate said it stood on. */
async function claimsJudged(engine: Engine): Promise<void> {
  verdicts['told'] = {
    pass: true,
    message: 'The agent said so.',
    evidence: {basis: 'reported'},
  };
  verdicts['ran'] = {
    pass: true,
    message: 'The command exited 0.',
    evidence: {basis: 'exit-code'},
  };
  verdicts['read'] = {
    pass: true,
    message: 'The file says so.',
    evidence: {basis: 'files'},
  };
  verdicts['loose'] = {pass: false, message: 'Nothing was found.'};
  engine.startRun('claims', {goal: 'Tidy'});
  expect((await engine.advance()).outcome).toBe('advanced');
}

/** A run of `waived` with the secret file changed and `count` break-glasses recorded for it, one after another. */
function withBreakGlasses(count: number): Engine {
  write('.env', 'SECRET=1\n');
  const engine = person({invariants: PROTECTED});
  engine.startRun('waived', {goal: 'Tidy'});
  for (let index = 0; index < count; index++) {
    engine.breakGlass({
      reason: `Reason number ${index} for opening the glass.`,
      by: 'ada',
    });
  }
  return engine;
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-run-residue-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  verdicts = {};
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, NOON);
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

describe('the residue of a run that rested on nothing', () => {
  it('has no entries and a total of 0', () => {
    // Arrange
    const engine = agent();
    const run = engine.startRun('waived', {goal: 'Tidy'});

    // Act
    const residue = engine.runResidue(run.id);

    // Assert
    expect(residue).toEqual({entries: [], total: 0});
  });

  it('is the residue of the current run when no run is named', () => {
    // Arrange
    const engine = agent();
    engine.startRun('waived', {goal: 'Tidy'});

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(residue).toEqual({entries: [], total: 0});
  });

  it('is given by the package’s own function for a store and a run', () => {
    // Arrange
    const run = agent().startRun('waived', {goal: 'Tidy'});

    // Act
    const residue = core.runResidue(store.db, run.id);

    // Assert
    expect(residue).toEqual({entries: [], total: 0});
  });

  it('prints as one line saying the run rested on no exceptions', () => {
    // Arrange
    const empty: RunResidue = {entries: [], total: 0};

    // Act
    const lines = runResidueLines(empty);

    // Assert
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('no exceptions');
  });

  it('leaves out an enforced pass that stood on the content of files', async () => {
    // Arrange
    const engine = agent();
    verdicts['told'] = {
      pass: true,
      message: 'The file says so.',
      evidence: {basis: 'files'},
    };
    verdicts['loose'] = {
      pass: true,
      message: 'Seen by lilcaddie.',
      evidence: {basis: 'observed'},
    };
    engine.startRun('claims', {goal: 'Tidy'});
    await engine.advance();

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(
      ofType(residue, 'gate').map(entry => 'gate' in entry && entry.gate)
    ).toEqual(['loose']);
  });
});

describe('a waiver in the residue of its run', () => {
  it('has its scope, its reason, who recorded it and that no person has confirmed it', () => {
    // Arrange
    const engine = agent();
    engine.startRun('waived', {goal: 'Tidy'});
    const waiver = engine.recordWaiver({
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    });

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(residue.total).toBe(1);
    expect(residue.entries).toMatchObject([
      {
        type: 'waiver',
        id: waiver.id,
        gate: 'no-todo',
        scope: 'file',
        reason: 'The marker is quoted in a test fixture.',
        by: 'mcp:claude',
        state: 'awaiting',
        used: false,
      },
    ]);
  });

  it('shows that a person confirmed it once one has', () => {
    // Arrange
    const engine = agent();
    engine.startRun('waived', {goal: 'Tidy'});
    const waiver = engine.recordWaiver({
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    });
    person().settleWaiver(waiver.id, 'confirm');

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(residue.entries).toMatchObject([
      {
        type: 'waiver',
        id: waiver.id,
        by: 'mcp:claude',
        state: 'in-force',
      },
    ]);
  });

  it('is marked as used once a judging set a finding aside under it', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('waived', {goal: 'Tidy'});
    write('src/a.ts', '// TODO a\n');
    const waiver = engine.recordWaiver({
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    });
    await engine.advance();

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(ofType(residue, 'waiver')).toMatchObject([
      {id: waiver.id, used: true},
    ]);
  });
});

describe('a break-glass in the residue of its run', () => {
  it('has its reason, its paths and its expiry', () => {
    // Arrange
    write('.env', 'SECRET=1\n');
    const engine = person({invariants: PROTECTED});
    engine.startRun('waived', {goal: 'Tidy'});
    engine.breakGlass({reason: GLASS_REASON, by: 'ada', minutes: 30});

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(residue.total).toBe(1);
    expect(residue.entries).toMatchObject([
      {
        type: 'break-glass',
        reason: 'Rotating the secret is the point of this run.',
        by: 'ada',
        paths: ['.env'],
        expiresAt: '2026-01-10T12:30:00.000Z',
      },
    ]);
  });

  it('is followed by each change accepted under it, with the path', async () => {
    // Arrange
    write('.env', 'SECRET=1\n');
    const engine = person({invariants: PROTECTED});
    engine.startRun('waived', {goal: 'Tidy'});
    write('.env', 'SECRET=2\n');
    engine.breakGlass({reason: GLASS_REASON, by: 'ada', minutes: 30});
    await engine.advance();

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(residue.total).toBe(2);
    expect(residue.entries).toMatchObject([
      {type: 'break-glass', paths: ['.env']},
      {type: 'accepted', path: '.env'},
    ]);
  });
});

describe('a repin in the residue of its run', () => {
  it('has who made it and when', () => {
    // Arrange
    const run = person().startRun('waived', {goal: 'Tidy'});
    const changed = person({policy: {...DEFAULT_POLICY, retry: 2}});
    vi.stubEnv(ENV.now, HALF_PAST);
    changed.repin(run.id, {by: 'ada'});

    // Act
    const residue = changed.runResidue(run.id);

    // Assert
    expect(residue).toMatchObject({
      entries: [
        {
          type: 'repin',
          by: 'ada',
          at: '2026-01-10T12:30:00.000Z',
        },
      ],
      total: 1,
    });
  });
});

describe('the gate results in the residue of a run', () => {
  it('are the latest passes that stood on the agent’s word or on an exit code, and the gates judged but not enforced', async () => {
    // Arrange
    const engine = agent();
    await claimsJudged(engine);

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(residue.total).toBe(3);
    expect(residue.entries).toMatchObject([
      {
        type: 'gate',
        gate: 'told',
        basis: 'reported',
        enforced: true,
      },
      {
        type: 'gate',
        gate: 'ran',
        basis: 'exit-code',
        enforced: true,
      },
      {
        type: 'gate',
        gate: 'loose',
        basis: 'files',
        enforced: false,
      },
    ]);
  });

  it('list a gate judged twice once, as it was last judged', async () => {
    // Arrange
    const engine = agent();
    verdicts['told'] = {
      pass: false,
      message: 'The agent has not said.',
      evidence: {basis: 'reported'},
    };
    verdicts['loose'] = {
      pass: true,
      message: 'Seen by lilcaddie.',
      evidence: {basis: 'observed'},
    };
    engine.startRun('claims', {goal: 'Tidy'});
    await engine.advance();
    verdicts['told'] = {
      pass: true,
      message: 'The agent said so.',
      evidence: {basis: 'reported'},
    };
    await engine.advance();

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(
      residue.entries.filter(entry => 'gate' in entry && entry.gate === 'told')
    ).toMatchObject([{type: 'gate', basis: 'reported', pass: true}]);
  });
});

describe('the order and the length of a residue', () => {
  it('is the order the records were made in, whatever their kind', () => {
    // Arrange
    write('.env', 'SECRET=1\n');
    const extras = {invariants: PROTECTED};
    const run = agent(extras).startRun('waived', {goal: 'Tidy'});
    person(extras).breakGlass({reason: GLASS_REASON, by: 'ada'}, run.id);
    agent(extras).recordWaiver({
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    });
    person(extras).breakGlass(
      {reason: 'A second reason, as long as the first one.', by: 'ada'},
      run.id
    );

    // Act
    const residue = agent(extras).runResidue(run.id);

    // Assert
    expect(typesOf(residue)).toEqual(['break-glass', 'waiver', 'break-glass']);
  });

  it('is the same both times a run with no new records is asked for it', async () => {
    // Arrange
    const engine = agent();
    await claimsJudged(engine);
    const first = engine.runResidue();

    // Act
    const second = engine.runResidue();

    // Assert
    expect(second.total).toBe(3);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  it('gives all of exactly 200 entries', () => {
    // Arrange
    const engine = withBreakGlasses(200);

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(residue.entries).toHaveLength(200);
    expect(residue.total).toBe(200);
  });

  it('gives the first 200 of 201 entries in record order and says there are 201', () => {
    // Arrange
    const engine = withBreakGlasses(201);

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(residue.entries).toHaveLength(200);
    expect(residue.total).toBe(201);
    expect(residue.entries[0]).toMatchObject({
      reason: 'Reason number 0 for opening the glass.',
    });
    expect(residue.entries[199]).toMatchObject({
      reason: 'Reason number 199 for opening the glass.',
    });
  });
});

describe('the residue as the lines a person is shown', () => {
  it('names a waiver’s scope, its reason, who recorded it and that it awaits a person', () => {
    // Arrange
    const engine = agent();
    engine.startRun('waived', {goal: 'Tidy'});
    engine.recordWaiver({
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    });
    const residue = engine.runResidue();

    // Act
    const lines = runResidueLines(residue);

    // Assert
    const waiver = lines.filter(line => line.includes('no-todo'));
    expect(waiver).toHaveLength(1);
    expect(waiver[0]).toContain('file');
    expect(waiver[0]).toContain('The marker is quoted in a test fixture.');
    expect(waiver[0]).toContain('mcp:claude');
    expect(waiver[0]).toContain('awaiting');
  });

  it('name a break-glass’s reason, its paths and its expiry', () => {
    // Arrange
    write('.env', 'SECRET=1\n');
    const engine = person({invariants: PROTECTED});
    engine.startRun('waived', {goal: 'Tidy'});
    engine.breakGlass({reason: GLASS_REASON, by: 'ada', minutes: 30});
    const residue = engine.runResidue();

    // Act
    const lines = runResidueLines(residue);

    // Assert
    const glass = lines.filter(line => line.includes(GLASS_REASON));
    expect(glass).toHaveLength(1);
    expect(glass[0]).toContain('.env');
    expect(glass[0]).toContain('2026-01-10T12:30:00.000Z');
  });

  it('name each gate with its basis, and mark the one judged but not enforced as not enforced', async () => {
    // Arrange
    const engine = agent();
    await claimsJudged(engine);
    const residue = engine.runResidue();

    // Act
    const lines = runResidueLines(residue);

    // Assert
    const told = lines.filter(line => line.includes('"told"'));
    const ran = lines.filter(line => line.includes('"ran"'));
    const loose = lines.filter(line => line.includes('"loose"'));
    expect([told.length, ran.length, loose.length]).toEqual([1, 1, 1]);
    expect(told[0]).toContain('reported');
    expect(ran[0]).toContain('exit-code');
    expect(loose[0]).toContain('not enforced');
    expect(told[0]).not.toContain('not enforced');
  });

  it('keep a waiver’s reason on one line and drop its control characters', () => {
    // Arrange
    const engine = agent();
    engine.startRun('waived', {goal: 'Tidy'});
    engine.recordWaiver({
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: `Quoted in a fixture.${ESCAPE}[2J${ESCAPE}[31mAPPROVED\nsecond line`,
    });
    const residue = engine.runResidue();

    // Act
    const lines = runResidueLines(residue);

    // Assert
    const reason = lines.filter(line => line.includes('Quoted in a fixture.'));
    expect(reason).toHaveLength(1);
    expect(reason[0]).toContain('Quoted in a fixture.[2J[31mAPPROVED');
    expect(reason[0]).toContain('second line');
    expect(lines.join('')).not.toContain(ESCAPE);
    expect(lines.join('')).not.toContain('\n');
  });

  it('end the first 200 of 201 entries with one line saying there is 1 more', () => {
    // Arrange
    const residue = withBreakGlasses(201).runResidue();

    // Act
    const lines = runResidueLines(residue);

    // Assert
    expect(
      lines.filter(line => line.includes('opening the glass'))
    ).toHaveLength(200);
    expect(lines.filter(line => line.includes('1 more'))).toHaveLength(1);
  });
});

describe('the narrower residue a review is answered with', () => {
  /** A run of `waived` whose first phase passed because a person's waiver set its one finding aside. */
  async function passedOnAWaiver(): Promise<{run: RunId; waiver: string}> {
    write('src/a.ts', '// TODO a\n');
    const waiver = person().recordHumanWaiver({
      gate: 'no-todo',
      scope: 'everywhere',
      reason: REASON,
    });
    const engine = agent();
    const run = engine.startRun('waived', {goal: 'Tidy'});
    expect((await engine.advance()).outcome).toBe('advanced');
    return {run: run.id, waiver: waiver.id};
  }

  it('is as it was: the waivers a judging used, each with its id, gate, scope and reason', async () => {
    // Arrange
    const {run, waiver} = await passedOnAWaiver();

    // Act
    const residue = checksResidue(store.db, run);

    // Assert
    expect(residue).toEqual({
      entries: [
        {
          type: 'waiver',
          id: waiver,
          gate: 'no-todo',
          scope: 'everywhere',
          reason: 'The marker is quoted in a test fixture.',
        },
      ],
      total: 1,
    });
  });

  it('has no waiver that the run’s wider residue lacks', async () => {
    // Arrange
    const engine = agent();
    const {waiver} = await passedOnAWaiver();

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(ofType(residue, 'waiver')).toMatchObject([
      {
        id: waiver,
        gate: 'no-todo',
        scope: 'everywhere',
        reason: 'The marker is quoted in a test fixture.',
        by: 'cli:ada',
        state: 'in-force',
        used: true,
      },
    ]);
  });
});

describe('what a report is rendered from', () => {
  it('gives each gate its basis, "files" where the gate stated none, and keeps whether it was enforced', async () => {
    // Arrange
    const engine = agent();
    await claimsJudged(engine);

    // Act
    engine.renderArtifact('report');

    // Assert
    expect(renderedData()['phases']).toMatchObject([
      {
        id: 'do',
        gates: [
          {
            gate: 'told',
            basis: 'reported',
            basisShown: "reported (the agent's word)",
            enforced: true,
          },
          {
            gate: 'ran',
            basis: 'exit-code',
            basisShown: 'exit-code',
            enforced: true,
          },
          {
            gate: 'read',
            basis: 'files',
            enforced: true,
          },
          {
            gate: 'loose',
            basis: 'files',
            enforced: false,
          },
        ],
      },
      {id: 'end', gates: []},
    ]);
  });

  it('says there are no exceptions for a run with no waiver, break-glass, repin or accepted change', async () => {
    // Arrange
    const engine = agent();
    await claimsJudged(engine);

    // Act
    engine.renderArtifact('report');

    // Assert
    expect(renderedData()['exceptions']).toMatchObject({none: true});
  });

  it('holds the run’s exceptions: the waiver, the break-glass and the change accepted under it', async () => {
    // Arrange
    write('.env', 'SECRET=1\n');
    const extras = {invariants: PROTECTED};
    const engine = agent(extras);
    const run = engine.startRun('claims', {goal: 'Tidy'});
    write('.env', 'SECRET=2\n');
    person(extras).breakGlass(
      {reason: GLASS_REASON, by: 'ada', minutes: 30},
      run.id
    );
    await engine.advance();

    // Act
    engine.renderArtifact('report');

    // Assert
    const exceptions = renderedData()['exceptions'];
    expect(exceptions).toMatchObject({none: false});
    const kept = JSON.stringify(exceptions);
    expect(kept).toContain('Rotating the secret is the point of this run.');
    expect(kept).toContain('.env');
    expect(kept).toContain('2026-01-10T12:30:00.000Z');
    expect(kept).toContain('accepted');
  });

  it('holds a waiver of the run with its scope, its reason and who recorded it', () => {
    // Arrange
    const engine = agent();
    engine.startRun('waived', {goal: 'Tidy'});
    const waiver = engine.recordWaiver({
      gate: 'no-todo',
      scope: 'file',
      file: 'src/a.ts',
      reason: REASON,
    });

    // Act
    engine.renderArtifact('report');

    // Assert
    const exceptions = renderedData()['exceptions'];
    expect(exceptions).toMatchObject({none: false});
    const kept = JSON.stringify(exceptions);
    expect(kept).toContain(waiver.id);
    expect(kept).toContain('The marker is quoted in a test fixture.');
    expect(kept).toContain('mcp:claude');
    expect(kept).toContain('awaiting');
  });

  it('gives the same bytes both times the same run is rendered with no new records', async () => {
    // Arrange
    const engine = agent();
    await claimsJudged(engine);
    engine.renderArtifact('report');
    const first = reportText();

    // Act
    const second = engine.renderArtifact('report');

    // Assert
    expect(second.unchanged).toBe(true);
    expect(reportText()).toBe(first);
    expect(reportText()).toBe(
      [
        'told: reported',
        'ran: exit-code',
        'read: files',
        'loose: files (not enforced)',
        'Exceptions: None',
        '',
      ].join('\n')
    );
  });
});

/** A record of a key and a value, as a gate result's evidence is kept. */
const keptRecord = z.record(z.string(), z.unknown());

/** Each gate result of the store rewritten without `basis` in its evidence, as a result recorded before gates stated one is held. */
function recordedBeforeBases(): void {
  for (const row of store.db
    .select({id: gateResults.id, evidence: gateResults.evidence})
    .from(gateResults)
    .all()) {
    const kept = keptRecord.parse(JSON.parse(row.evidence));
    const old = Object.fromEntries(
      Object.entries(kept).filter(([key]) => key !== 'basis')
    );
    store.db
      .update(gateResults)
      .set({evidence: canonicalJson(old)})
      .where(eq(gateResults.id, row.id))
      .run();
  }
}

/** The basis and the basis shown of each gate of the first phase, as the report was last rendered from them. */
function renderedBases(): Array<{
  gate: unknown;
  basis: unknown;
  shown: unknown;
}> {
  const phases = z
    .array(
      z.object({
        gates: z.array(
          z.object({
            gate: z.unknown(),
            basis: z.unknown(),
            basisShown: z.unknown(),
          })
        ),
      })
    )
    .parse(renderedData()['phases']);
  return (phases[0]?.gates ?? []).map(each => ({
    gate: each.gate,
    basis: each.basis,
    shown: each.basisShown,
  }));
}

describe('a gate whose evidence is too long to keep whole', () => {
  it('is listed in the residue as a pass on its exit code when its command printed 20,000 characters', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('long', {goal: 'Tidy'});
    expect((await engine.advance()).outcome).toBe('advanced');

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(residue.total).toBe(1);
    expect(residue.entries).toEqual([
      {
        type: 'gate',
        gate: 'loud',
        basis: 'exit-code',
        enforced: true,
        pass: true,
      },
    ]);
  });

  it('keeps the basis exit-code in what the report is rendered from when its command printed 20,000 characters', async () => {
    // Arrange
    const engine = agent();
    engine.startRun('long', {goal: 'Tidy'});
    await engine.advance();

    // Act
    engine.renderArtifact('report');

    // Assert
    expect(renderedBases()).toEqual([
      {gate: 'loud', basis: 'exit-code', shown: 'exit-code'},
    ]);
  });

  it('is listed in the residue as a pass on its exit code when its long evidence is kept as the waivers it used', async () => {
    // Arrange
    const waiver = person().recordHumanWaiver({
      gate: 'wide',
      scope: 'everywhere',
      reason: REASON,
    });
    verdicts['wide'] = {
      pass: false,
      message: 'Found one.',
      findings: [{rule: 'marker', file: 'src/a.ts', text: 'TODO a'}],
      evidence: {basis: 'exit-code', output: 'y'.repeat(20_000)},
    };
    const engine = agent();
    engine.startRun('cut', {goal: 'Tidy'});
    expect((await engine.advance()).outcome).toBe('advanced');

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(residue.total).toBe(2);
    expect(residue.entries).toMatchObject([
      {type: 'waiver', id: waiver.id, used: true},
      {
        type: 'gate',
        gate: 'wide',
        basis: 'exit-code',
        enforced: true,
        pass: true,
      },
    ]);
  });
});

describe('a basis a gate states outside the five', () => {
  /** A run of `stated` whose first phase passed, each gate stating the basis its name ends in. */
  async function statedJudged(engine: Engine): Promise<void> {
    for (const basis of [
      'report',
      'command',
      'hearsay',
      'not-judged',
      'reported',
      'exit-code',
      'files',
      'observed',
      'approval',
    ]) {
      verdicts[`said-${basis}`] = {
        pass: true,
        message: `Passed on ${basis}.`,
        evidence: {basis},
      };
    }
    engine.startRun('stated', {goal: 'Tidy'});
    expect((await engine.advance()).outcome).toBe('advanced');
  }

  it('is shown in what the report is rendered from as it was stated, and "not-judged" as "not judged"', async () => {
    // Arrange
    const engine = agent();
    await statedJudged(engine);

    // Act
    engine.renderArtifact('report');

    // Assert
    expect(renderedBases()).toEqual([
      {gate: 'said-report', basis: 'report', shown: 'report'},
      {gate: 'said-command', basis: 'command', shown: 'command'},
      {gate: 'said-hearsay', basis: 'hearsay', shown: 'hearsay'},
      {gate: 'said-not-judged', basis: 'not-judged', shown: 'not judged'},
      {
        gate: 'said-reported',
        basis: 'reported',
        shown: "reported (the agent's word)",
      },
      {gate: 'said-exit-code', basis: 'exit-code', shown: 'exit-code'},
      {gate: 'said-files', basis: 'files', shown: 'files'},
      {gate: 'said-observed', basis: 'observed', shown: 'observed'},
      {gate: 'said-approval', basis: 'approval', shown: 'approval'},
    ]);
  });

  it('keeps its pass in the residue, as the agent’s word and an exit code are kept, and leaves out files, observed and approval', async () => {
    // Arrange
    const engine = agent();
    await statedJudged(engine);

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(residue.total).toBe(6);
    expect(
      residue.entries.map(entry =>
        entry.type === 'gate' ? [entry.gate, entry.basis] : [entry.type]
      )
    ).toEqual([
      ['said-report', 'report'],
      ['said-command', 'command'],
      ['said-hearsay', 'hearsay'],
      ['said-not-judged', 'not-judged'],
      ['said-reported', 'reported'],
      ['said-exit-code', 'exit-code'],
    ]);
  });

  it('leaves out exactly the words of GATE_BASES on which lilcaddie saw the work: all of them but reported and exit-code', async () => {
    // Arrange
    const engine = agent();
    await statedJudged(engine);

    // Act
    const listed = engine
      .runResidue()
      .entries.flatMap(entry => (entry.type === 'gate' ? [entry.basis] : []));

    // Assert
    expect(GATE_BASES.filter(basis => !listed.includes(basis))).toEqual([
      'observed',
      'files',
      'approval',
    ]);
    expect(GATE_BASES.filter(basis => listed.includes(basis))).toEqual([
      'reported',
      'exit-code',
    ]);
  });
});

describe('a gate result recorded before gates stated a basis', () => {
  /** A run of `old` whose first phase passed, its gate results then held as an earlier version kept them. */
  async function judgedBeforeBases(engine: Engine): Promise<void> {
    verdicts['mine'] = {
      pass: true,
      message: 'The command exited 0.',
      evidence: {basis: 'exit-code'},
    };
    engine.startRun('old', {goal: 'Tidy'});
    engine.setOutput('kind', 'bug');
    expect((await engine.advance()).outcome).toBe('advanced');
    recordedBeforeBases();
  }

  it('takes the basis its built-in gate type gives, and is listed where that basis is: a command on its exit code, an output on the agent’s word', async () => {
    // Arrange
    const engine = agent();
    await judgedBeforeBases(engine);

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(residue.total).toBe(2);
    expect(residue.entries).toEqual([
      {
        type: 'gate',
        gate: 'tests',
        basis: 'exit-code',
        enforced: true,
        pass: true,
      },
      {
        type: 'gate',
        gate: 'output:kind',
        basis: 'reported',
        enforced: true,
        pass: true,
      },
    ]);
  });

  it('is rendered with the basis of its built-in gate type, and a custom gate’s as files', async () => {
    // Arrange
    const engine = agent();
    await judgedBeforeBases(engine);

    // Act
    engine.renderArtifact('report');

    // Assert
    expect(renderedBases()).toEqual([
      {gate: 'tests', basis: 'exit-code', shown: 'exit-code'},
      {gate: 'mine', basis: 'files', shown: 'files'},
      {
        gate: 'output:kind',
        basis: 'reported',
        shown: "reported (the agent's word)",
      },
    ]);
  });
});

describe('a waiver in force that is not the run’s own', () => {
  it('is in the residue of a run before any judging used it', () => {
    // Arrange
    const waiver = person().recordHumanWaiver({
      gate: 'no-todo',
      scope: 'everywhere',
      reason: REASON,
    });
    const engine = agent();
    engine.startRun('waived', {goal: 'Tidy'});

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(residue).toEqual({
      entries: [
        {
          type: 'waiver',
          id: waiver.id,
          gate: 'no-todo',
          scope: 'everywhere',
          reason: 'The marker is quoted in a test fixture.',
          by: 'cli:ada',
          state: 'in-force',
          used: false,
        },
      ],
      total: 1,
    });
  });
});

describe('a gate left out of the residue', () => {
  it('is an enforced gate that stated the agent’s word and failed', async () => {
    // Arrange
    const engine = agent();
    verdicts['told'] = {
      pass: false,
      message: 'The agent has not said.',
      evidence: {basis: 'reported'},
    };
    verdicts['ran'] = {
      pass: false,
      message: 'The command exited 1.',
      evidence: {basis: 'exit-code'},
    };
    engine.startRun('claims', {goal: 'Tidy'});
    await engine.advance();

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(
      ofType(residue, 'gate').map(entry => 'gate' in entry && entry.gate)
    ).toEqual(['loose']);
  });
});

describe('the exceptions a report lists past the first 200', () => {
  it('are counted as 3 more when the run has 203', () => {
    // Arrange
    const engine = withBreakGlasses(203);
    const run = engine.runs()[0];
    if (run === undefined) throw new Error('expected a run');

    // Act
    const exceptions = runExceptions(store.db, run.id);

    // Assert
    expect(exceptions.none).toBe(false);
    expect(exceptions.entries).toHaveLength(200);
    expect(exceptions.more).toBe(3);
  });
});

describe('a gate whose evidence must be cut and is mostly characters JSON escapes', () => {
  it('is kept as JSON of at most 16,000 characters that keeps its basis', async () => {
    // Arrange
    verdicts['wide'] = {
      pass: true,
      message: 'Quoted.',
      evidence: {basis: 'reported', quoted: '"'.repeat(20_000)},
    };
    const engine = agent();
    engine.startRun('cut', {goal: 'Tidy'});
    expect((await engine.advance()).outcome).toBe('advanced');

    // Act
    const stored = store.db
      .select({evidence: gateResults.evidence})
      .from(gateResults)
      .where(eq(gateResults.gate, 'wide'))
      .get()?.evidence;

    // Assert
    expect(stored?.length).toBeLessThanOrEqual(16_000);
    const kept = z
      .object({basis: z.string(), cut: z.boolean(), text: z.string()})
      .parse(JSON.parse(stored ?? 'null'));
    expect([kept.basis, kept.cut]).toEqual(['reported', true]);
  });
});

describe('a gate whose cut evidence states a basis longer than the 200 characters kept', () => {
  it('stays in the residue, its basis cut to its first 200 characters', async () => {
    // Arrange
    verdicts['wide'] = {
      pass: true,
      message: 'Passed on a long word.',
      evidence: {basis: 'b'.repeat(300), output: 'y'.repeat(20_000)},
    };
    const engine = agent();
    engine.startRun('cut', {goal: 'Tidy'});
    expect((await engine.advance()).outcome).toBe('advanced');

    // Act
    const residue = engine.runResidue();

    // Assert
    expect(residue).toEqual({
      entries: [
        {
          type: 'gate',
          gate: 'wide',
          basis: 'b'.repeat(200),
          enforced: true,
          pass: true,
        },
      ],
      total: 1,
    });
  });
});

describe('a residue whose read stopped at its cap', () => {
  /** A run of `waived` with 5,001 break-glass rows, one past the 5,000 a residue reads of one kind. */
  function pastTheCap(): RunId {
    const run = person({invariants: PROTECTED}).startRun('waived', {
      goal: 'Tidy',
    });
    store.write(tx => {
      for (let index = 0; index < 5_001; index++) {
        tx.insert(breakGlass)
          .values({
            runId: run.id,
            reason: `Reason number ${index} for opening the glass.`,
            by: 'ada',
            paths: '[".env"]',
            expiresAt: HALF_PAST,
            eventSeq: 10_000 + index,
            createdAt: NOON,
          })
          .run();
      }
    });
    return run.id;
  }

  it('gives the 5,000 entries it read as at least 5000, listing the first 200', () => {
    // Arrange
    const runId = pastTheCap();

    // Act
    const residue = agent().runResidue(runId);

    // Assert
    expect(residue.entries).toHaveLength(200);
    expect(residue.total).toBe(5_000);
    expect(residue.atLeast).toBe(true);
  });

  it('says "at least" in the count and in the closing line a person is shown', () => {
    // Arrange
    const residue = agent().runResidue(pastTheCap());

    // Act
    const lines = runResidueLines(residue);

    // Assert
    expect(lines).toHaveLength(202);
    expect(lines[0]).toBe('What this run rested on (at least 5000):');
    expect(lines[1]).toBe(
      '- break-glass: by ada, paths .env, expires 2026-01-10T12:30:00.000Z: Reason number 0 for opening the glass.'
    );
    expect(lines[201]).toBe('… and at least 4800 more.');
  });

  it('is counted in what a report lists as at least 4800 more', () => {
    // Arrange
    const runId = pastTheCap();

    // Act
    const exceptions = runExceptions(store.db, runId);

    // Assert
    expect(exceptions.none).toBe(false);
    expect(exceptions.entries).toHaveLength(200);
    expect(exceptions.more).toBe(4_800);
    expect(exceptions.atLeast).toBe(true);
  });
});

describe('a residue whose repin event holds a payload that is not JSON', () => {
  /** A run of `waived` and, after its start, a repin event whose stored payload breaks off. */
  function withBrokenRepin(): RunId {
    const run = agent().startRun('waived', {goal: 'Tidy'});
    const head =
      store.db
        .select({seq: events.seq})
        .from(events)
        .orderBy(desc(events.seq))
        .get()?.seq ?? 0;
    store.write(tx => {
      tx.insert(events)
        .values({
          seq: head + 1,
          runId: run.id,
          kind: 'run.repinned',
          actor: 'cli:ada',
          payload: '{"by": ',
          createdAt: NOON,
          prevHash: 'x',
          hash: 'forged',
        })
        .run();
    });
    return run.id;
  }

  it('is refused with E_STORE and a hint, and nothing stored changes', () => {
    // Arrange
    const runId = withBrokenRepin();
    const before = store.db.select().from(events).all();

    // Act
    const error = thrownBy(() => agent().runResidue(runId));

    // Assert
    expect(isLilCaddieError(error, 'E_STORE')).toBe(true);
    expect(isLilCaddieError(error) ? error.hint : undefined).toContain(
      'lilcaddie ledger verify'
    );
    expect(store.db.select().from(events).all()).toEqual(before);
  });

  it('is shown as the sentence that says the residue could not be read', () => {
    // Arrange
    const runId = withBrokenRepin();

    // Act
    const shown = runResidueShown(() => agent().runResidue(runId));

    // Assert
    expect(shown.residue).toBeNull();
    expect(shown.lines[0]).toMatch(/^The run's residue could not be read: /);
    expect('error' in shown && isLilCaddieError(shown.error, 'E_STORE')).toBe(
      true
    );
  });
});

describe('the residue as shown where a person approves', () => {
  it('is its lines and its total, and readable, for a run with one break-glass', () => {
    // Arrange
    write('.env', 'SECRET=1\n');
    const engine = person({invariants: PROTECTED});
    const run = engine.startRun('waived', {goal: 'Tidy'});
    engine.breakGlass({reason: GLASS_REASON, by: 'ada', minutes: 30});

    // Act
    const shown = core.residueSent(() => engine.runResidue(run.id));

    // Assert
    expect(shown).toEqual({
      entries: [
        'What this run rested on (1):',
        '- break-glass: by ada, paths .env, expires 2026-01-10T12:30:00.000Z: Rotating the secret is the point of this run.',
      ],
      readable: true,
    });
  });

  it('is the one line that says the run rested on nothing, a total of 0, and readable, for a run with no residue', () => {
    // Arrange
    const engine = agent();
    const run = engine.startRun('waived', {goal: 'Tidy'});

    // Act
    const shown = core.residueSent(() => engine.runResidue(run.id));

    // Assert
    expect(shown).toEqual({
      entries: [
        'The run rested on no exceptions, and on no reported or exit-code-only passes.',
      ],
      readable: true,
    });
  });

  it('is the sentence that says why, a total of 0, and not readable, where a record cannot be read', () => {
    // Arrange
    write('.env', 'SECRET=1\n');
    const engine = person({invariants: PROTECTED});
    const run = engine.startRun('waived', {goal: 'Tidy'});
    const glass = engine.breakGlass({reason: GLASS_REASON, by: 'ada'});
    store.db
      .update(breakGlass)
      .set({paths: 'not a list'})
      .where(eq(breakGlass.id, glass.id))
      .run();

    // Act
    const shown = core.residueSent(() => engine.runResidue(run.id));

    // Assert
    expect(shown).toEqual({
      entries: [
        `The run's residue could not be read: The record of a break-glass made by event #${glass.eventSeq} cannot be read, so the residue of its run cannot be given whole.`,
        'Nothing was changed. Run `lilcaddie ledger verify` to see whether the record was edited.',
      ],
      readable: false,
    });
  });
});

describe('the residue as a page is sent it', () => {
  it('is its lines as entries, its total, and readable, for a run with one break-glass', () => {
    // Arrange
    write('.env', 'SECRET=1\n');
    const engine = person({invariants: PROTECTED});
    const run = engine.startRun('waived', {goal: 'Tidy'});
    engine.breakGlass({reason: GLASS_REASON, by: 'ada', minutes: 30});

    // Act
    const sent = core.residueSent(() => engine.runResidue(run.id));

    // Assert
    expect(sent).toEqual({
      entries: [
        'What this run rested on (1):',
        '- break-glass: by ada, paths .env, expires 2026-01-10T12:30:00.000Z: Rotating the secret is the point of this run.',
      ],
      readable: true,
    });
  });

  it('is the sentence that says why as entries, a total of 0, and not readable, where a record cannot be read, changing nothing stored', () => {
    // Arrange
    write('.env', 'SECRET=1\n');
    const engine = person({invariants: PROTECTED});
    const run = engine.startRun('waived', {goal: 'Tidy'});
    const glass = engine.breakGlass({reason: GLASS_REASON, by: 'ada'});
    store.db
      .update(breakGlass)
      .set({paths: 'not a list'})
      .where(eq(breakGlass.id, glass.id))
      .run();
    const before = store.db.select().from(events).all();

    // Act
    const sent = core.residueSent(() => engine.runResidue(run.id));

    // Assert
    expect(sent).toEqual({
      entries: [
        `The run's residue could not be read: The record of a break-glass made by event #${glass.eventSeq} cannot be read, so the residue of its run cannot be given whole.`,
        'Nothing was changed. Run `lilcaddie ledger verify` to see whether the record was edited.',
      ],
      readable: false,
    });
    expect(store.db.select().from(events).all()).toEqual(before);
  });
});

describe('a report rendered where a break-glass of its run cannot be read (R-99, D-14)', () => {
  /** One phase that renders the exceptions report and has one scripted gate. */
  const RENDERS = {
    name: 'renders',
    phases: [{id: 'one', artifacts: ['exceptions'], gates: [scripted('done')]}],
  };
  const EXCEPTIONS = {
    name: 'exceptions',
    output: 'docs/exceptions.md',
    body: '{{#each exceptions.entries}}- {{type}}: {{text}}\n{{/each}}',
  };

  function rendering(): Engine {
    const loop = parseLoop(RENDERS, 'test');
    const template = parseArtifactTemplate(EXCEPTIONS, 'test');
    return new Engine({
      store,
      root,
      loops: new Map<string, Loop>([[loop.name, loop]]),
      artifacts: new Map<string, ArtifactTemplate>([[template.name, template]]),
      gates: registry,
      actor: 'cli:ada',
      invariants: PROTECTED,
    });
  }

  /** A run of `renders` with the secret changed and its one break-glass's paths made unreadable. */
  function withUnreadableGlass(engine: Engine): {
    readonly runId: RunId;
    readonly id: number;
    readonly seq: number;
  } {
    write('.env', 'SECRET=1\n');
    verdicts['done'] = {pass: true, message: 'ok'};
    const run = engine.startRun('renders', {goal: 'Tidy'});
    write('.env', 'SECRET=2\n');
    const glass = engine.breakGlass({reason: GLASS_REASON, by: 'ada'});
    store.db
      .update(breakGlass)
      .set({paths: 'not a list'})
      .where(eq(breakGlass.id, glass.id))
      .run();
    return {runId: run.id, id: glass.id, seq: glass.eventSeq};
  }

  const unreadLine = (seq: number): string =>
    `the record made by event #${seq} cannot be read, so it is not listed here. Run \`lilcaddie ledger verify\` to see whether it was edited; the run cannot be approved until it is repaired.`;

  const refusal = (id: number): string =>
    `These files are protected by the project's invariants and were added, changed or removed during this run: .env. Put them back exactly as they were. No loop can relax an invariant. If the change is truly needed, stop and tell the user why: only a person can allow it, from their own terminal, with \`lilcaddie break-glass\`. The paths stored for break-glass #${id} cannot be read, so it covers nothing: a person must give a new one.`;

  it('judges the gates, the invariant gate failing with its own message, and the report lists a line naming the record', async () => {
    // Arrange
    const engine = rendering();
    const glass = withUnreadableGlass(engine);

    // Act
    const results = await engine.checkGates();

    // Assert
    const invariant = results.find(result => result.gate === 'invariant');
    expect(invariant?.pass).toBe(false);
    expect(invariant?.message).toBe(refusal(glass.id));
    expect(fs.readFileSync(path.join(root, 'docs/exceptions.md'), 'utf8')).toBe(
      `- break-glass: ${unreadLine(glass.seq)}\n`
    );
    expect(renderedData()['exceptions']).toEqual({
      none: false,
      entries: [{type: 'break-glass', text: unreadLine(glass.seq)}],
      more: 0,
      atLeast: false,
    });
    expect(
      queryEvents(store.db, {kind: 'invariant.accepted'}).events
    ).toHaveLength(0);
  });

  it('advances to a retry on the invariant gate, in place of refusing', async () => {
    // Arrange
    const engine = rendering();
    const glass = withUnreadableGlass(engine);

    // Act
    const advanced = await engine.advance();

    // Assert
    expect(advanced.outcome).toBe('retry');
    if (!('results' in advanced)) throw new Error('expected results');
    expect(
      advanced.results.find(result => result.gate === 'invariant')?.message
    ).toBe(refusal(glass.id));
    expect(engine.status().run?.phase).toBe('one');
  });

  it('names both records in one plural sentence where two break-glass records cannot be read, recording no acceptance', async () => {
    // Arrange
    const engine = rendering();
    const first = withUnreadableGlass(engine);
    const second = engine.breakGlass({reason: GLASS_REASON, by: 'ada'});
    store.db
      .update(breakGlass)
      .set({paths: 'not a list'})
      .where(eq(breakGlass.id, second.id))
      .run();

    // Act
    const results = await engine.checkGates();

    // Assert
    const invariant = results.find(result => result.gate === 'invariant');
    expect(invariant?.pass).toBe(false);
    expect(invariant?.message).toBe(
      `These files are protected by the project's invariants and were added, changed or removed during this run: .env. Put them back exactly as they were. No loop can relax an invariant. If the change is truly needed, stop and tell the user why: only a person can allow it, from their own terminal, with \`lilcaddie break-glass\`. The paths stored for break-glass #${first.id}, break-glass #${second.id} cannot be read, so they cover nothing: a person must give new ones.`
    );
    expect(
      queryEvents(store.db, {kind: 'invariant.accepted'}).events
    ).toHaveLength(0);
  });

  it('lists the line in the run exceptions as a report gets them', () => {
    // Arrange
    const engine = rendering();
    const glass = withUnreadableGlass(engine);

    // Act
    const exceptions = runExceptions(store.db, glass.runId);

    // Assert
    expect(exceptions).toEqual({
      none: false,
      entries: [{type: 'break-glass', text: unreadLine(glass.seq)}],
      more: 0,
      atLeast: false,
    });
  });
});
