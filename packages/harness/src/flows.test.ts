/**
 * The built-in flows, installed into real projects and driven from their
 * first phase to human approval. These are the acceptance tests for the flows
 * and for the engine underneath them: custom gates from files, protected
 * paths, verdicts that send work back, artifacts and approval all have to
 * work together for a run to finish.
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {
  loadProject,
  openProject,
  type Engine,
  type OpenProject,
} from '@looprig/core';
import {isLooprigError} from '@looprig/shared';
import {
  allowLongTests,
  clearLooprigEnv,
  printFile,
  thrownBy,
  writeFixture,
} from '@looprig/testing';

import {
  SCANNER_VARIABLES,
  findFlow,
  installFlow,
  listFlows,
  missingPrograms,
  scaffoldFlow,
} from './flows.js';
import {syncHarnesses} from './sync.js';

// Each flow is driven through its gates, which run shell commands: dozens a test.
allowLongTests();

let root: string;
const sessions: OpenProject[] = [];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-flow-'));
  clearLooprigEnv();
  fs.mkdirSync(path.join(root, '.looprig'));
});

afterEach(() => {
  for (const session of sessions.splice(0)) session.close();
  fs.rmSync(root, {recursive: true, force: true});
});

const write = (relative: string, content: string): void => {
  writeFixture(root, relative, content);
};
const read = (relative: string): string =>
  fs.readFileSync(path.join(root, relative), 'utf8');
const exists = (relative: string): boolean =>
  fs.existsSync(path.join(root, relative));

const FLOWS = [
  'bug',
  'feature',
  'migration',
  'onboard',
  'product-idea',
  'security',
  'teach',
  'tech-debt',
];

/** "The tests": passes once the file GREEN exists. No program is started. */
const TESTS = printFile('GREEN');
/** "The scanners": report findings until the file CLEAN exists. */
const SCANNER = printFile('CLEAN');
/** Variables a test sets to SCANNER rather than TESTS. */
const SCANNERS = new Set(['sast_command', 'sca_command', 'secrets_command']);
/** Optional tools the tests leave unset. */
const UNSET = new Set([
  'mutation_command',
  'deps_command',
  'dast_command',
  'test_report',
  'integration_report',
  'visual_command',
  'visual_report',
  'accessibility_command',
]);

/**
 * A real PNG: `width` by `height`, every pixel one grey when `flat`, else a
 * gradient. Built by hand so the tests need no image package.
 */
function png(width: number, height: number, flat = false): Buffer {
  const chunk = (type: string, body: Buffer): Buffer => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'latin1');
    // The gate does not check the CRC, so four zero bytes stand in for it.
    return Buffer.concat([head, body, Buffer.alloc(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width * 3; x++) {
      rows[y * (width * 3 + 1) + 1 + x] = flat ? 200 : (x + y) % 256;
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const writeBytes = (relative: string, bytes: Buffer): void => {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, bytes);
};

/** The variables the tests install a flow with: stand-ins that start no program. */
function testVariables(name: string): Record<string, string> {
  return Object.fromEntries(
    Object.keys(findFlow(name, root).manifest.variables).map(key => [
      key,
      SCANNERS.has(key) ? SCANNER : UNSET.has(key) ? '' : TESTS,
    ])
  );
}

function install(name: string): void {
  installFlow(root, findFlow(name, root), {variables: testVariables(name)});
}

function engine(): Engine {
  const session = openProject(root);
  sessions.push(session);
  return session.engine;
}

const SLUG = 'csv-export';
/** Writes one of a run's documents. */
const doc = (area: string, name: string, body: string): void => {
  write(`docs/${area}/${SLUG}/${name}.md`, body);
};
/** A document with the given sections, each holding one line, then `extra`. */
const sections = (names: readonly string[], extra = ''): string =>
  `${names.map(name => `## ${name}\nSomething true about ${name}.\n`).join('\n')}\n${extra}\n`;

/** The failing gates' messages, after one advance. */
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

/** One gate's result from one advance, whether or not the phase passed. */
async function gateOf(
  run: Engine,
  gate: string
): Promise<{
  pass: boolean;
  message: string;
  evidence: Readonly<Record<string, unknown>>;
}> {
  const advanced = await run.advance();
  if (advanced.outcome === 'concurrent' || advanced.outcome === 'not-active') {
    throw new Error(`advance: ${advanced.outcome}`);
  }
  const result = advanced.results.find(found => found.gate === gate);
  if (result === undefined) {
    throw new Error(
      `no gate "${gate}" among ${advanced.results.map(r => r.gate).join(', ')}`
    );
  }
  return result;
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

/** The security phase of a code flow: a review of A01 to A10, and clean scans. */
async function secure(run: Engine, area: string, next: string): Promise<void> {
  doc(
    area,
    'security',
    sections(
      ['Threat model', 'OWASP Top 10', 'Scans', 'Findings', 'Verdict'],
      'A01 A02 A03 A04 A05 A06 A07 A08 A09 A10 each checked.'
    )
  );
  run.addEvidence({kind: 'security-scan', summary: 'all three scanners clean'});
  run.setOutput('security_verdict', 'pass');
  write('CLEAN', 'no findings\n');
  await advanceTo(run, 'accessibility');
  await accessible(run, area, next);
}

const ACCESSIBILITY = [
  'Scope',
  'Automated checks',
  'Keyboard',
  'Names and structure',
  'Findings',
  'Verdict',
];

/** The accessibility phase of a code flow: checked, and nothing found. */
async function accessible(
  run: Engine,
  area: string,
  next: string
): Promise<void> {
  doc(area, 'accessibility', sections(ACCESSIBILITY));
  run.addEvidence({kind: 'accessibility-check', summary: 'axe-core: clean'});
  run.setOutput('accessibility_verdict', 'pass');
  await advanceTo(run, next);
}

/** The last phase of every flow: a human approves, and the run completes. */
async function approveAndFinish(run: Engine, report: string): Promise<string> {
  // Only a human approves: the agent's advance escalates, and costs no attempt.
  expect((await run.advance()).outcome).toBe('escalated');
  run.approveRun(undefined, {by: 'chris'});
  expect((await run.advance()).outcome).toBe('completed');
  expect(run.verifyLedger().ok).toBe(true);
  return read(report);
}

const UNITS = (id: string): string => `### U-1 Export logic
Files: \`src/export.js\`
Depends on: none
- [ ] T-1 [${id}-1] Change exportOrders (\`src/export.js\`)

### U-2 Route
Files: \`src/route.js\`
Depends on: U-1
- [ ] T-2 [${id}-1] [${id}-2] Change the route (\`src/route.js\`)
`;

const plan = (
  id: string,
  ticked: boolean,
  units = UNITS(id),
  extra = ''
): string =>
  `# Plan\n\n## Review of inputs\n- No conflicts.\n\n## Approach\nLogic first, then the route. ${extra}\n\n## Work units\n\n${units.replaceAll('[ ]', ticked ? '[x]' : '[ ]')}`;

const RESEARCH = sections(
  ['Question', 'Options', 'Comparison', 'Recommendation', 'Sources'],
  '- OPT-1 by hand\n- OPT-2 a package\n- OPT-3 another\nhttps://example.com/a https://example.com/b https://example.com/c'
);

describe('the flows looprig ships', () => {
  it('are these eight; the shared gates are not a flow', () => {
    expect(listFlows().map(flow => flow.manifest.name)).toEqual(FLOWS);
    expect(listFlows().every(flow => flow.builtIn)).toBe(true);
  });

  it.each(FLOWS)(
    '%s installs a project that loads, with a skill for every phase and a file for every gate',
    name => {
      install(name);
      const project = loadProject(root);
      const loop = project.loops.get(name);
      expect(loop).toBeDefined();
      for (const phase of loop?.phases ?? []) {
        expect(phase.skill, phase.id).toBe(`looprig-${name}-${phase.id}`);
        expect(exists(`.looprig/skills/${phase.skill ?? ''}/SKILL.md`)).toBe(
          true
        );
        for (const gate of phase.gates) {
          if (gate.type === 'custom') {
            expect(Object.hasOwn(project.gates, gate.name), gate.name).toBe(
              true
            );
          }
        }
      }
      // The last phase of every flow is a human's decision.
      expect(loop?.phases.at(-1)?.gates.map(gate => gate.type)).toContain(
        'approval'
      );
      // Nothing is left to fill in.
      for (const file of fs.readdirSync(path.join(root, '.looprig'), {
        recursive: true,
      })) {
        const full = path.join(root, '.looprig', String(file));
        if (fs.statSync(full).isFile()) {
          expect(fs.readFileSync(full, 'utf8'), String(file)).not.toMatch(
            /__[A-Z_]+__|§/
          );
        }
      }
    }
  );

  it.each(FLOWS)(
    'every %s skill is strict: the same seven parts, with MUST and MUST NOT rules',
    name => {
      install(name);
      const skills = fs
        .readdirSync(path.join(root, '.looprig/skills'))
        .filter(skill => skill.startsWith(`looprig-${name}-`));
      // One skill per phase: none missing, and none left over.
      const phases = loadProject(root).loops.get(name)?.phases ?? [];
      expect(phases.length).toBeGreaterThan(2);
      expect(skills.sort()).toEqual(
        phases.map(phase => `looprig-${name}-${phase.id}`).sort()
      );
      for (const skill of skills) {
        const text = read(`.looprig/skills/${skill}/SKILL.md`);
        for (const heading of [
          '## 1. Read first',
          '## 2. Write',
          '## 3. Steps',
          '## 4. You MUST',
          '## 5. You MUST NOT',
          '## 6. STOP and ask the user when',
          '## 7. Done when',
          '## Handoff',
        ]) {
          expect(text, `${skill}: ${heading}`).toContain(heading);
        }
        expect(text, skill).toMatch(/^description: ["']Use when /m);
        expect(text, skill).toContain(
          'You MUST NOT declare this phase finished'
        );
        // The first step names the phase the skill is for.
        const phase = skill.slice(`looprig-${name}-`.length);
        expect(text, skill).toContain(`Confirm the phase is \`${phase}\``);
      }
    }
  );

  it('all eight install side by side: they share their gates and commands', () => {
    for (const name of FLOWS) install(name);
    const project = loadProject(root);
    expect([...project.loops.keys()].sort()).toEqual(FLOWS);
    expect(Object.keys(project.gates).sort()).toEqual([
      'accessibility-check',
      'bench-baseline',
      'bench-defined',
      'bench-kept',
      'bench-met',
      'context-written',
      'doc-complete',
      'ids-traced',
      'mutation-score',
      'output-equals',
      'security-scan',
      'tasks-done',
      'tests-run',
      'units-isolated',
      'visual-check',
    ]);
    const synced = syncHarnesses(root);
    // One skill per phase of each flow, and the two every flow shares.
    expect(synced.skills).toHaveLength(17 + 12 + 16 + 16 + 10 + 12 + 3 + 5 + 2);
    expect(synced.commands).toEqual([
      'looprig-audit',
      'looprig-bug',
      'looprig-create',
      'looprig-feature',
      'looprig-feature-clarify',
      'looprig-help',
      'looprig-migrate',
      'looprig-next',
      'looprig-onboard',
      'looprig-product-idea',
      'looprig-security',
      'looprig-status',
      'looprig-teach',
      'looprig-tech-debt',
      'looprig-visual',
    ]);
    expect(
      synced.skills.filter(skill => !skill.startsWith('looprig-'))
    ).toEqual([]);
    expect(read('.claude/skills/looprig-feature-plan/SKILL.md')).toContain(
      'name: looprig-feature-plan'
    );
    expect(read('.gemini/commands/looprig-migrate.toml')).toContain('{{args}}');
  });

  it('every command asks looprig what the application is before it acts', () => {
    for (const name of FLOWS) install(name);
    const commands = fs.readdirSync(path.join(root, '.looprig', 'commands'));

    expect(commands).toHaveLength(15);
    for (const command of commands) {
      expect(read(`.looprig/commands/${command}`), command).toContain(
        'Call `app_context`.'
      );
    }
  });

  it('the create command teaches gates the loop schema accepts, each one as written', () => {
    install('feature');
    const command = read('.looprig/commands/looprig-create.md');
    const gates = [...command.matchAll(/`(\{"type": "[^`]+\})`/g)].map(
      found => found[1] ?? ''
    );

    // Every gate in its table, and the custom one shown beside it.
    expect(gates).toHaveLength(8);
    for (const written of gates) {
      const gate = JSON.parse(
        written.replace('<its file name without .mjs>', 'tasks-done')
      ) as unknown;
      write(
        '.looprig/loops/made.json',
        JSON.stringify({
          name: 'made',
          phases: [
            {
              id: 'work',
              gates: [gate],
              outputs: {verdict: {enum: ['approve', 'changes']}},
              onFail: {retry: 1, then: {goto: 'work'}},
              protect: ['tests/**'],
            },
          ],
        })
      );
      // It loads, and the gate is there as the type it was written as. (A
      // phase with protected files carries a gate of its own for those.)
      const loaded = loadProject(root).loops.get('made')?.phases[0]?.gates;
      expect(
        loaded?.map(found => found.type),
        written
      ).toContain(/"type": "([a-z]+)"/.exec(written)?.[1]);
    }
  });

  it('the create command says of grep, timeouts and failure what the engine does', async () => {
    install('feature');
    const command = read('.looprig/commands/looprig-create.md');
    write(
      '.looprig/loops/made.json',
      JSON.stringify({
        name: 'made',
        phases: [
          {
            id: 'work',
            gates: [
              {type: 'grep', path: 'docs/plan.md', pattern: '^## Risks'},
              {type: 'command', run: TESTS},
            ],
          },
        ],
      })
    );
    const run = engine();
    const loop = run.loop('made');
    const [, check] = loop.phases[0]?.gates ?? [];

    // "A grep pattern is tried on each line by itself", and "a file that is
    // not there has no line that matches".
    expect(command).toContain('tried on each line by itself');
    run.startRun('made');
    expect(await refusal(run)).toContain('none found');
    write('docs/plan.md', '# Plan\n\n## Risks\nNone.\n');
    write('GREEN', 'done\n');
    expect((await run.advance()).outcome).toBe('completed');

    // "stopped after ten minutes", and "tried again ... three times".
    expect(command).toContain('stopped after ten minutes');
    expect(check).toMatchObject({type: 'command', timeoutMs: 600_000});
    expect(command).toContain('three\n  times');
    expect(run.status().maxAttempts).toBe(4);
  });

  it('the create command’s start-command template is one sync accepts, and never names a run’s arguments itself', () => {
    install('feature');
    const command = read('.looprig/commands/looprig-create.md');
    const template = /```markdown\n([\s\S]*?)\n {3}```/.exec(command)?.[1];

    expect(template).toBeDefined();
    // Claude Code would put what the person typed after /loop-create there.
    expect(command.match(/\$ARGUMENTS/g)).toHaveLength(1);
    write(
      '.looprig/commands/made.md',
      (template ?? '')
        .replaceAll(/^ {3}/gm, '')
        .replaceAll('<ARGUMENTS>', '$' + 'ARGUMENTS')
        .replaceAll('<name>', 'made')
        .replaceAll('<what>', 'the thing to make')
    );
    const synced = syncHarnesses(root, {harnesses: ['claude', 'gemini']});

    expect(synced.commands).toContain('made');
    expect(read('.gemini/commands/made.toml')).toContain(
      'Start a looprig made run for: {{args}}'
    );
    expect(read('.claude/commands/made.md')).toContain(
      "description: 'Start a made run through looprig'"
    );
  });

  it('the create command writes nothing before the person agrees, and never starts a run', () => {
    install('feature');
    const command = read('.looprig/commands/looprig-create.md');

    expect(command).toContain(
      'You MUST NOT write any file before I agree to the proposal in step 6.'
    );
    expect(command).toContain('You MUST NOT start a run of the new loop.');
    expect(command.indexOf('STOP and wait for me to agree')).toBeLessThan(
      command.indexOf('After I agree, write')
    );
  });

  it('the feature flow has these phases, in this order', () => {
    install('feature');
    expect(
      loadProject(root)
        .loops.get('feature')
        ?.phases.map(phase => phase.id)
    ).toEqual([
      'idea',
      'spec',
      'investigate',
      'research',
      'impact',
      'plan',
      'architecture',
      'plan-audit',
      'tests',
      'implement',
      'run-tests',
      'review',
      'security',
      'accessibility',
      'verify',
      'audit',
      'ship',
    ]);
  });

  it('writes the chosen test command into the loop', () => {
    installFlow(root, findFlow('feature', root), {
      variables: {test_command: 'pnpm test -- "a b"'},
    });
    const loop = read('.looprig/loops/feature.json');
    expect(loop).toContain('"command": "pnpm test -- \\"a b\\""');
    // The integration command took its default.
    expect(loop).toContain('"command": "npm test"');
  });

  it('is the project’s own once installed: edits are kept unless forced', () => {
    install('feature');
    const file = '.looprig/skills/looprig-feature-idea/SKILL.md';
    write(file, 'our own version\n');
    const error = thrownBy(() => {
      install('feature');
    });
    expect(isLooprigError(error, 'E_SYNC_CONFLICT')).toBe(true);
    expect(String(error)).toContain(file);
    expect(read(file)).toBe('our own version\n');

    installFlow(root, findFlow('feature', root), {
      variables: testVariables('feature'),
      force: true,
    });
    expect(read(file)).toContain('name: looprig-feature-idea');
  });

  it('takes out what an earlier looprig installed under the names before the prefix, only when forced', () => {
    // As an earlier looprig left it: the same flow, its files unprefixed.
    write(
      '.looprig/skills/feature-idea/SKILL.md',
      '---\nname: feature-idea\n---\n'
    );
    write('.looprig/commands/feature.md', 'Start a feature.\n');
    write('.looprig/commands/loop-next.md', 'Continue.\n');
    // Never looprig's: a skill of the person's own is not touched.
    write('.looprig/skills/our-review/SKILL.md', '# ours\n');

    const kept = installFlow(root, findFlow('feature', root), {
      variables: testVariables('feature'),
    });
    expect(kept.earlier).toEqual([
      '.looprig/commands/feature.md',
      '.looprig/commands/loop-next.md',
      '.looprig/skills/feature-idea/SKILL.md',
    ]);
    expect(fs.existsSync(path.join(root, '.looprig/commands/feature.md'))).toBe(
      true
    );

    const forced = installFlow(root, findFlow('feature', root), {
      variables: testVariables('feature'),
      force: true,
    });
    expect(forced.earlier).toHaveLength(3);
    for (const file of forced.earlier) {
      expect(fs.existsSync(path.join(root, file)), file).toBe(false);
    }
    expect(fs.existsSync(path.join(root, '.looprig/skills/feature-idea'))).toBe(
      false
    );
    expect(read('.looprig/skills/our-review/SKILL.md')).toBe('# ours\n');
    expect(
      installFlow(root, findFlow('feature', root), {
        variables: testVariables('feature'),
      }).earlier
    ).toEqual([]);
  });

  it('installing twice changes nothing', () => {
    install('feature');
    const again = installFlow(root, findFlow('feature', root), {
      variables: testVariables('feature'),
    });
    expect(again.written).toEqual([]);
    expect(again.unchanged.length).toBeGreaterThan(20);
  });

  it('refuses a variable the flow does not have, and a flow that does not exist', () => {
    const unknown = thrownBy(() =>
      installFlow(root, findFlow('feature', root), {variables: {tests: 'x'}})
    );
    expect(isLooprigError(unknown, 'E_INVALID_INPUT')).toBe(true);
    expect(String(unknown)).toMatch(/has no variable "tests"/);
    expect(exists('.looprig/loops')).toBe(false);

    const missing = thrownBy(() => findFlow('nope', root));
    expect(isLooprigError(missing, 'E_NOT_FOUND')).toBe(true);
    expect(String(missing)).toMatch(/Built-in flows: bug, feature/);
  });
});

describe('a flow of your own', () => {
  const manifest = (extra: Record<string, unknown> = {}): string =>
    JSON.stringify({name: 'house', description: 'Our way.', ...extra});

  it('installs from any folder that holds a flow.json', () => {
    write(
      'team/house/flow.json',
      manifest({
        variables: {
          test_command: {description: 'Tests.', default: 'npm test'},
        },
      })
    );
    write(
      'team/house/loops/house.json',
      JSON.stringify({
        name: 'house',
        phases: [
          {id: 'fix', gates: [{type: 'command', run: '__TEST_COMMAND__'}]},
        ],
      })
    );
    write('team/house/commands/house.md', 'Do it our way: $ARGUMENTS\n');
    write('team/house/README.md', '# not installed\n');

    const flow = findFlow('team/house', root);
    expect(flow.builtIn).toBe(false);
    const result = installFlow(root, flow, {
      variables: {test_command: 'make test'},
    });
    expect([...result.written].sort()).toEqual([
      '.looprig/commands/house.md',
      '.looprig/loops/house.json',
    ]);
    expect(
      loadProject(root).loops.get('house')?.phases[0]?.gates[0]
    ).toMatchObject({run: 'make test'});
  });

  it('writes a value into a gate’s code as a value, whatever it holds', () => {
    write(
      'team/house/flow.json',
      manifest({
        variables: {report: {description: 'Where.', default: 'out.json'}},
      })
    );
    write(
      'team/house/gates/ready.mjs',
      "export default () => ({pass: true, message: '__REPORT__'});\n"
    );
    // What would end the string and run the rest, written in literally.
    const value = "x'}); process.exit(7); ({a: `${1}`, b: '";
    installFlow(root, findFlow('team/house', root), {
      variables: {report: value},
    });

    const code = read('.looprig/gates/ready.mjs');
    expect(code).toContain("\\'");
    // Still one string literal, and it says what was given: read back as
    // the literal it is, with nothing of it left over as code.
    const literal = /message: '((?:[^'\\]|\\.)*)'\}\);\n$/.exec(code);
    expect(literal).not.toBeNull();
    expect(
      (literal?.[1] ?? '').replaceAll(
        /\\(['`$\\"])/g,
        (_, char: string) => char
      )
    ).toBe(value);
  });

  it('may include another folder, and its own files win over the included ones', () => {
    write('team/common/gates/ready.mjs', 'export default () => "common";\n');
    write('team/common/commands/help.md', 'Common help.\n');
    write('team/house/flow.json', manifest({include: ['../common']}));
    write('team/house/commands/help.md', 'House help.\n');
    installFlow(root, findFlow('team/house', root));
    expect(read('.looprig/gates/ready.mjs')).toContain('common');
    expect(read('.looprig/commands/help.md')).toBe('House help.\n');

    write('team/broken/flow.json', manifest({include: ['../nowhere']}));
    write('team/broken/commands/x.md', 'x\n');
    expect(
      String(thrownBy(() => installFlow(root, findFlow('team/broken', root))))
    ).toMatch(/includes "\.\.\/nowhere", which is not a folder/);
  });

  it('refuses a flow that tries to write outside the parts a flow may hold', () => {
    write('bad/flow.json', manifest());
    write('bad/state/looprig.db', 'not a database');
    const error = thrownBy(() => installFlow(root, findFlow('bad', root)));
    expect(isLooprigError(error, 'E_INVALID_DEFINITION')).toBe(true);
    expect(String(error)).toMatch(/is not something a flow can install/);
    expect(exists('.looprig/state')).toBe(false);
  });

  it('`flow new` starts one that loads and can be run', async () => {
    expect(scaffoldFlow(root, 'house')).toEqual([
      '.looprig/loops/house.json',
      '.looprig/skills/house-plan/SKILL.md',
      '.looprig/commands/house.md',
    ]);
    const run = engine();
    run.startRun('house');
    run.addEvidence({kind: 'plan', summary: 'the plan'});
    expect((await run.advance()).outcome).toBe('advanced');
    // It will not write over what is there.
    expect(
      isLooprigError(
        thrownBy(() => scaffoldFlow(root, 'house')),
        'E_SYNC_CONFLICT'
      )
    ).toBe(true);
    expect(
      isLooprigError(
        thrownBy(() => scaffoldFlow(root, 'Our House')),
        'E_INVALID_INPUT'
      )
    ).toBe(true);
  });
});

// ------------------------------------------------------------- feature run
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
const F = 'features';
const IDEA = ['Problem', 'Who it is for', 'Success looks like', 'Out of scope'];
const ARCHITECTURE = [
  'Approach',
  'Components',
  'File placement',
  'Data flow',
  'Decisions',
  'Alternatives rejected',
];
/** An architecture that says where each file the plan creates will go. */
const architecture = (extra: string): string =>
  sections(ARCHITECTURE, extra).replace(
    'Something true about File placement.',
    '- `src/export.js` and `src/route.js`: source, in `src/` like the rest.'
  );

/** Does every feature phase up to, and not including, the plan. */
async function featureToPlan(run: Engine): Promise<void> {
  run.startRun('feature', {goal: 'Let users export their orders'});
  run.setOutput('slug', SLUG);
  doc(F, 'idea', sections(IDEA));
  await advanceTo(run, 'spec');
  doc(F, 'spec', SPEC);
  run.setOutput('has_ui', true);
  await advanceTo(run, 'investigate');
  doc(
    F,
    'investigation',
    sections(['How it works today', 'Relevant code', 'Constraints', 'Unknowns'])
  );
  run.addEvidence({kind: 'investigation', summary: 'ran the order tests'});
  await advanceTo(run, 'research');
  doc(F, 'research', RESEARCH);
  run.addEvidence({kind: 'research', summary: 'compared three options'});
  await advanceTo(run, 'impact');
  doc(
    F,
    'impact',
    sections([
      'Files and modules touched',
      'Behaviour that changes',
      'Risks',
      'Data and migrations',
      'Rollback',
    ])
  );
  run.setOutput('risk', 'low');
  await advanceTo(run, 'plan');
}

/** Ends in the feature flow's `tests` phase. */
async function featureToTests(run: Engine): Promise<void> {
  await featureToPlan(run);
  doc(F, 'plan', plan('AC', false));
  await advanceTo(run, 'architecture');
  doc(
    F,
    'architecture',
    architecture('Chose OPT-2; rejected OPT-1 and OPT-3.')
  );
  await advanceTo(run, 'plan-audit');
  doc(
    F,
    'plan-audit',
    sections(
      ['Spec coverage', 'Architecture conformance', 'Findings', 'Verdict'],
      'AC-1 and AC-2 are covered.'
    )
  );
  run.addEvidence({kind: 'plan-audit', summary: 'checked the plan'});
  run.setOutput('plan_verdict', 'pass');
  await advanceTo(run, 'tests');
}

const TESTS_DOC = (
  id: string,
  names = ['Unit', 'Integration', 'End to end']
): string => sections(names, `${id}-1 and ${id}-2 each have a test.`);

/** Ends in the feature flow's `review` phase, built and green. */
async function featureToReview(run: Engine): Promise<void> {
  await featureToTests(run);
  doc(F, 'tests', TESTS_DOC('AC'));
  run.addEvidence({kind: 'test-run', summary: '2 failed'});
  await advanceTo(run, 'implement');
  doc(F, 'plan', plan('AC', true));
  write('GREEN', 'done\n');
  run.setOutput('summary', 'Users can export their orders as CSV.');
  await advanceTo(run, 'run-tests');
  run.addEvidence({kind: 'test-run', summary: '2 passed'});
  await advanceTo(run, 'review');
}

describe('the feature flow, run', () => {
  it('takes a feature from idea to shipping approval', async () => {
    install('feature');
    const run = engine();
    await featureToReview(run);

    doc(F, 'review', sections(['Scope', 'Findings', 'Verdict']));
    run.addEvidence({kind: 'review', summary: 'read the diff'});
    run.setOutput('review_verdict', 'approve');
    await advanceTo(run, 'security');
    await secure(run, F, 'verify');

    doc(
      F,
      'verification',
      sections(['Functional checks', 'Visual checks', 'Integration tests'])
    );
    writeBytes(`docs/${F}/${SLUG}/screenshots/export.png`, png(320, 240));
    run.addEvidence({kind: 'verification', summary: 'walked both criteria'});
    await advanceTo(run, 'audit');

    doc(
      F,
      'audit',
      sections(['Traceability', 'Deviations', 'Verdict'], 'AC-1 met. AC-2 met.')
    );
    run.setOutput('audit_verdict', 'pass');
    await advanceTo(run, 'ship');

    const report = await approveAndFinish(run, `docs/${F}/${SLUG}/report.md`);
    expect(report).toContain(`# ${SLUG} — feature report`);
    expect(report).toContain('**Status:** completed');
    expect(report).toContain('Users can export their orders as CSV.');
    expect(report).toContain('- [passed] Shipping approval');
  });

  it('the first phase cannot pass until the slug names the folder', async () => {
    install('feature');
    const run = engine();
    run.startRun('feature', {goal: 'x'});
    doc(F, 'idea', sections(IDEA));
    expect(await refusal(run)).toMatch(/This run has no folder yet/);
  });

  it('a document from another run never satisfies this one', async () => {
    install('feature');
    write('docs/features/older-feature/idea.md', sections(IDEA));
    const run = engine();
    run.startRun('feature', {goal: 'x'});
    run.setOutput('slug', SLUG);
    expect(await refusal(run)).toMatch(
      /docs\/features\/csv-export\/idea\.md does not exist/
    );
  });

  it('a spec with an unanswered question, or no numbered criteria, does not pass', async () => {
    install('feature');
    const run = engine();
    run.startRun('feature', {goal: 'x'});
    run.setOutput('slug', SLUG);
    doc(F, 'idea', sections(IDEA));
    await advanceTo(run, 'spec');
    run.setOutput('has_ui', false);
    doc(
      F,
      'spec',
      '## Summary\nx\n\n## Acceptance criteria\nIt works. [NEEDS CLARIFICATION: for whom?]\n\n## Non-goals\nx\n\n## Open questions\n'
    );
    const message = await refusal(run);
    expect(message).toMatch(/"Open questions" is empty/);
    expect(message).toMatch(/number the items AC-1, AC-2/);
    expect(message).toMatch(/resolve every "NEEDS CLARIFICATION"/);
  });

  it('research needs at least two options and two sources', async () => {
    install('feature');
    const run = engine();
    run.startRun('feature', {goal: 'x'});
    run.setOutput('slug', SLUG);
    doc(F, 'idea', sections(IDEA));
    await advanceTo(run, 'spec');
    doc(F, 'spec', SPEC);
    run.setOutput('has_ui', false);
    await advanceTo(run, 'investigate');
    doc(
      F,
      'investigation',
      sections([
        'How it works today',
        'Relevant code',
        'Constraints',
        'Unknowns',
      ])
    );
    run.addEvidence({kind: 'investigation', summary: 'looked'});
    await advanceTo(run, 'research');
    run.addEvidence({kind: 'research', summary: 'searched'});
    doc(
      F,
      'research',
      sections(
        ['Question', 'Options', 'Comparison', 'Recommendation', 'Sources'],
        'OPT-1 only. https://example.com/a'
      )
    );
    const message = await refusal(run);
    expect(message).toMatch(/it has 1 OPT item\(s\) and needs at least 2/);
    expect(message).toMatch(/it cites 1 source URL\(s\) and needs at least 2/);
  });

  it('the architecture must answer every option the research found', async () => {
    install('feature');
    const run = engine();
    await featureToPlan(run);
    doc(F, 'plan', plan('AC', false));
    await advanceTo(run, 'architecture');
    doc(F, 'architecture', architecture('Chose OPT-2.'));
    expect(await refusal(run)).toMatch(
      /architecture\.md does not mention OPT-1, OPT-3 from .*research\.md/
    );
  });

  it('a plan that leaves a criterion without a task does not pass', async () => {
    install('feature');
    const run = engine();
    await featureToPlan(run);
    doc(F, 'plan', plan('AC', false, UNITS('AC').replace(' [AC-2]', '')));
    expect(await refusal(run)).toMatch(
      /plan\.md does not mention AC-2 from .*spec\.md/
    );
  });

  it.each([
    [
      'two units own the same file',
      UNITS('AC').replace(
        'Files: `src/route.js`',
        'Files: `src/route.js`, `src/export.js`'
      ),
      /U-1 and U-2 both own `src\/export\.js`/,
    ],
    [
      'one unit owns a folder that holds another unit’s file',
      UNITS('AC').replace('Files: `src/route.js`', 'Files: `src`'),
      /U-1 and U-2 both own `src\/export\.js` \/ `src`/,
    ],
    [
      'a unit does not say which files it owns',
      UNITS('AC').replace('Files: `src/route.js`\n', ''),
      /U-2 does not say which files it owns/,
    ],
    [
      'a unit does not say what it depends on',
      UNITS('AC').replace('Depends on: none\n', ''),
      /U-1 does not say what it depends on/,
    ],
    [
      'a unit depends on one below it',
      UNITS('AC').replace('Depends on: none', 'Depends on: U-2'),
      /U-1 depends on U-2, which is not a unit above it/,
    ],
    [
      'a task sits outside every unit',
      `- [ ] T-9 [AC-1] Loose task (\`src/loose.js\`)\n\n${UNITS('AC')}`,
      /T-9 are not inside a work unit/,
    ],
    [
      'the tasks are not grouped into units at all',
      '- [ ] T-1 [AC-1] [AC-2] Do it all (`src/export.js`)\n',
      /has no work units/,
    ],
  ])('a plan where %s does not pass', async (_label, units, message) => {
    install('feature');
    const run = engine();
    await featureToPlan(run);
    doc(F, 'plan', plan('AC', false, units));
    expect(await refusal(run)).toMatch(message);
  });

  it('the plan audit is read-only, and "revise" sends the work back to planning', async () => {
    install('feature');
    const run = engine();
    await featureToPlan(run);
    doc(F, 'plan', plan('AC', false));
    await advanceTo(run, 'architecture');
    doc(F, 'architecture', architecture('OPT-1 OPT-2 OPT-3'));
    await advanceTo(run, 'plan-audit');
    doc(
      F,
      'plan-audit',
      sections(
        ['Spec coverage', 'Architecture conformance', 'Findings', 'Verdict'],
        'AC-1, AC-2.'
      )
    );

    // Editing an audited document fails the gate, whatever the verdict.
    doc(F, 'spec', `${SPEC}\nA quiet change.\n`);
    run.addEvidence({kind: 'plan-audit', summary: 'checked the plan'});
    run.setOutput('plan_verdict', 'pass');
    expect(await refusal(run)).toMatch(
      /protected in phase "plan-audit".*spec\.md/
    );
    doc(F, 'spec', SPEC);

    run.addEvidence({kind: 'plan-audit', summary: 'checked the plan'});

    run.setOutput('plan_verdict', 'revise');
    expect(await refusal(run)).toMatch(
      /plan_verdict is "revise", and this phase only passes on "pass"/
    );
    expect(run.status().phase?.id).toBe('plan');
  });

  it('tests that already pass before the feature exists are refused', async () => {
    install('feature');
    const run = engine();
    await featureToTests(run);
    doc(F, 'tests', TESTS_DOC('AC'));
    run.addEvidence({kind: 'test-run', summary: 'ran'});
    write('GREEN', 'too early\n');
    expect(await refusal(run)).toMatch(/passes, but the work is not done yet/);
  });

  it('the build cannot pass with a task unticked, or by editing a test', async () => {
    install('feature');
    write('tests/export.test.js', 'the test\n');
    const run = engine();
    await featureToTests(run);
    doc(F, 'tests', TESTS_DOC('AC'));
    run.addEvidence({kind: 'test-run', summary: '2 failed'});
    await advanceTo(run, 'implement');
    run.setOutput('summary', 'Built it.');

    doc(F, 'plan', plan('AC', true).replace('- [x] T-2', '- [ ] T-2'));
    expect(await refusal(run)).toMatch(
      /1 of 2 task\(s\) in .*plan\.md are not done: T-2/
    );

    doc(F, 'plan', plan('AC', true));
    write('tests/export.test.js', 'the test, weakened\n');
    expect(await refusal(run)).toMatch(
      /protected in phase "implement".*tests\/export\.test\.js/
    );
  });

  it('a review that asks for changes sends the work back to where tests are written, and it can come forward again', async () => {
    install('feature');
    const run = engine();
    await featureToReview(run);
    doc(F, 'review', sections(['Scope', 'Findings', 'Verdict']));
    run.addEvidence({kind: 'review', summary: 'read the diff'});
    run.setOutput('review_verdict', 'changes');
    expect(await refusal(run)).toMatch(
      /If the verdict is right, call loop_advance again/
    );
    await refusal(run);
    // Not the build: a finding may be that a test is missing, and tests are
    // protected in the build.
    expect(run.status().phase?.id).toBe('tests');

    // The code exists now, so the suite passes. On the first visit that
    // refused the phase; on a return visit it must not.
    run.addEvidence({
      kind: 'test-run',
      summary: 'return visit: one test added',
    });
    const red = await gateOf(run, 'custom:tests-run');
    expect(red.pass).toBe(true);
    expect(red.message).toMatch(
      /Does not apply on a return visit: review_verdict is already set/
    );
    expect(run.status().phase?.id).toBe('implement');
    await advanceTo(run, 'run-tests');
    run.addEvidence({kind: 'test-run', summary: 'all pass'});
    await advanceTo(run, 'review');
    run.addEvidence({kind: 'review', summary: 'read the diff'});
    run.setOutput('review_verdict', 'approve');
    await advanceTo(run, 'security');
  });

  it('every flow with a code review sends its changes back to the phase that writes tests', () => {
    const routes = Object.fromEntries(
      ['feature', 'bug', 'migration', 'tech-debt', 'security'].map(name => {
        install(name);
        const review = loadProject(root)
          .loops.get(name)
          ?.phases.find(phase => phase.outputs['review_verdict'] !== undefined);
        const then = review?.onFail?.then;
        return [name, typeof then === 'object' ? then.goto : then];
      })
    );
    // The build can send work back there too, before any review. `summary`
    // is set in the build, so the failing-tests gate stands down for both.
    const red = loadProject(root)
      .loops.get('feature')
      ?.phases.find(phase => phase.id === 'tests')
      ?.gates.find(gate => gate.type === 'custom' && gate.name === 'tests-run');
    expect(red?.type === 'custom' && red.options['unlessSet']).toEqual([
      'review_verdict',
      'summary',
    ]);
    expect(routes).toEqual({
      feature: 'tests',
      bug: 'reproduce',
      migration: 'safety-net',
      'tech-debt': 'safety-net',
      security: 'tests',
    });
  });

  it('work with a user interface needs a screenshot', async () => {
    install('feature');
    const run = engine();
    await featureToReview(run);
    doc(F, 'review', sections(['Scope', 'Findings', 'Verdict']));
    run.addEvidence({kind: 'review', summary: 'read the diff'});
    run.setOutput('review_verdict', 'approve');
    await advanceTo(run, 'security');
    await secure(run, F, 'verify');
    doc(
      F,
      'verification',
      sections(['Functional checks', 'Visual checks', 'Integration tests'])
    );
    run.addEvidence({kind: 'verification', summary: 'checked'});

    expect(await refusal(run)).toMatch(
      /needs at least 1 screenshot\(s\) in docs\/features\/csv-export\/screenshots\//
    );
    // None of these is a picture of the work, whatever its name says.
    const shots = `docs/${F}/${SLUG}/screenshots`;
    write(`${shots}/empty.png`, '');
    write(`${shots}/text.png`, 'pixels');
    writeBytes(`${shots}/blank.png`, png(320, 240, true));
    writeBytes(`${shots}/tiny.png`, png(20, 20));
    const refused = await refusal(run);
    expect(refused).toMatch(/has 0 that count/);
    expect(refused).toContain('empty.png is empty');
    expect(refused).toContain('text.png is not a readable PNG');
    expect(refused).toContain('blank.png is one flat colour: a blank capture');
    expect(refused).toContain('tiny.png is 20×20, smaller than 200×200');

    writeBytes(`${shots}/real.png`, png(320, 240));
    // What was looked at is on record: its size and its hash, and that only
    // the agent vouches for what it shows.
    const result = await gateOf(run, 'custom:visual-check');
    expect(result.pass).toBe(true);
    expect(result.message).toContain("rests on the agent's word");
    expect(result.evidence).toMatchObject({
      basis: 'files',
      images: [{name: 'real.png', type: 'png', width: 320, height: 240}],
    });
    expect(run.status().phase?.id).toBe('audit');
  });
});

// ----------------------------------------------------------------- bug run
describe('the bug flow, run', () => {
  const B = 'bugs';
  const BUG = sections(
    [
      'Symptom',
      'Steps to reproduce',
      'Actual behaviour',
      'Expected behaviour',
      'Severity',
    ],
    '- AC-1 the file opens\n- AC-2 commas stay in one column'
  );

  it('takes a bug from report to shipping approval, and will not let it be "fixed" before it is reproduced', async () => {
    install('bug');
    const run = engine();
    run.startRun('bug', {goal: 'Exports are corrupted by commas'});
    run.setOutput('slug', SLUG);
    doc(B, 'bug', BUG);
    run.setOutput('severity', 'high');
    run.setOutput('has_ui', false);
    await advanceTo(run, 'reproduce');

    // A "reproduction" that passes reproduces nothing.
    doc(
      B,
      'tests',
      sections(
        ['Reproduction', 'Observed failure', 'Other tests'],
        'AC-1, AC-2'
      )
    );
    run.addEvidence({kind: 'reproduction', summary: 'ran it'});
    write('GREEN', 'x\n');
    expect(await refusal(run)).toMatch(/passes, but the work is not done yet/);
    fs.rmSync(path.join(root, 'GREEN'));
    await advanceTo(run, 'root-cause');

    doc(
      B,
      'root-cause',
      sections([
        'Cause',
        'Why it was not caught',
        'Where else',
        'Blast radius of the fix',
      ])
    );
    run.addEvidence({kind: 'investigation', summary: 'followed the data'});
    // The cause is found, not fixed: the suite must still fail here.
    write('GREEN', 'x\n');
    expect(await refusal(run)).toMatch(/passes, but the work is not done yet/);
    fs.rmSync(path.join(root, 'GREEN'));
    await advanceTo(run, 'plan');

    doc(B, 'plan', plan('AC', false));
    await advanceTo(run, 'fix');
    doc(B, 'plan', plan('AC', true));
    write('GREEN', 'fixed\n');
    run.setOutput('summary', 'Fields are quoted.');
    await advanceTo(run, 'run-tests');
    run.addEvidence({kind: 'test-run', summary: 'all pass'});
    await advanceTo(run, 'review');
    doc(B, 'review', sections(['Scope', 'Findings', 'Verdict']));
    run.addEvidence({kind: 'review', summary: 'read the diff'});
    run.setOutput('review_verdict', 'approve');
    await advanceTo(run, 'security');
    await secure(run, B, 'verify');
    doc(
      B,
      'verification',
      sections(['Functional checks', 'Visual checks', 'Integration tests'])
    );
    run.addEvidence({kind: 'verification', summary: 'followed the steps'});
    await advanceTo(run, 'audit');
    doc(
      B,
      'audit',
      sections(['Traceability', 'Deviations', 'Verdict'], 'AC-1, AC-2 met.')
    );
    run.setOutput('audit_verdict', 'pass');
    await advanceTo(run, 'ship');

    const report = await approveAndFinish(run, `docs/${B}/${SLUG}/report.md`);
    expect(report).toContain('**Severity:** high');
    expect(report).toContain('**Fix:** Fields are quoted.');
  });
});

// ----------------------------------------------------------- migration run
describe('the migration flow, run', () => {
  const M = 'migrations';
  const SCOPE = sections(
    [
      'From',
      'To',
      'In scope',
      'Out of scope',
      'Behaviours to preserve',
      'Done means',
    ],
    '- B-1 exports one row per order\n- B-2 refuses the signed-out'
  );
  const MUTATION = sections(['Tool and command', 'Score', 'Surviving mutants']);

  /** Ends in the `mutation` phase, with the safety net written and green. */
  async function toMutation(run: Engine): Promise<void> {
    // The old code works: its tests pass before anything is moved.
    write('GREEN', 'legacy\n');
    run.startRun('migration', {goal: 'Move from moment to date-fns'});
    run.setOutput('slug', SLUG);
    doc(M, 'scope', SCOPE);
    run.setOutput('has_ui', false);
    await advanceTo(run, 'investigate');
    doc(
      M,
      'investigation',
      sections([
        'How it works today',
        'Relevant code',
        'Constraints',
        'Unknowns',
      ])
    );
    run.addEvidence({kind: 'investigation', summary: 'found 12 usages'});
    await advanceTo(run, 'research');
    doc(M, 'research', RESEARCH);
    run.addEvidence({kind: 'research', summary: 'read the migration guide'});
    await advanceTo(run, 'impact');
    doc(
      M,
      'impact',
      sections([
        'Files and modules touched',
        'Behaviour that changes',
        'Risks',
        'Data and migrations',
        'Rollback',
      ])
    );
    run.setOutput('risk', 'medium');
    await advanceTo(run, 'safety-net');
    doc(
      M,
      'tests',
      TESTS_DOC('B', ['Unit', 'Integration', 'End to end', 'Already covered'])
    );
    run.addEvidence({kind: 'test-run', summary: '14 passed'});
    await advanceTo(run, 'mutation');
  }

  it('takes a migration from scope to shipping approval, behind mutation-tested tests', async () => {
    install('migration');
    const run = engine();
    await toMutation(run);

    doc(M, 'mutation', MUTATION);
    run.setOutput('mutation_score', 88);
    run.addEvidence({kind: 'mutation', summary: '41 mutants, 36 killed'});
    await advanceTo(run, 'plan');

    doc(
      M,
      'plan',
      plan('B', false, UNITS('B'), 'Following OPT-2; not OPT-1 or OPT-3.')
    );
    await advanceTo(run, 'plan-audit');
    doc(
      M,
      'plan-audit',
      sections(
        ['Scope coverage', 'Safety of the steps', 'Findings', 'Verdict'],
        'B-1, B-2'
      )
    );
    run.addEvidence({kind: 'plan-audit', summary: 'checked the plan'});
    run.setOutput('plan_verdict', 'pass');
    await advanceTo(run, 'migrate');

    doc(
      M,
      'plan',
      plan('B', true, UNITS('B'), 'Following OPT-2; not OPT-1 or OPT-3.')
    );
    run.setOutput('summary', 'Dates now use date-fns.');
    await advanceTo(run, 'run-tests');

    run.addEvidence({kind: 'test-run', summary: '14 passed'});
    run.setOutput('mutation_score_after', 90);
    await advanceTo(run, 'review');

    doc(M, 'review', sections(['Scope', 'Findings', 'Verdict']));
    run.addEvidence({kind: 'review', summary: 'read the diff'});
    run.setOutput('review_verdict', 'approve');
    await advanceTo(run, 'security');
    await secure(run, M, 'verify');

    doc(
      M,
      'verification',
      sections(
        [
          'Functional checks',
          'Visual checks',
          'Integration tests',
          'Leftovers',
        ],
        'B-1 same. B-2 same.'
      )
    );
    run.addEvidence({
      kind: 'verification',
      summary: 'compared before and after',
    });
    await advanceTo(run, 'audit');

    doc(
      M,
      'audit',
      sections(['Traceability', 'Deviations', 'Verdict'], 'B-1, B-2 preserved.')
    );
    run.setOutput('audit_verdict', 'pass');
    await advanceTo(run, 'ship');

    const report = await approveAndFinish(run, `docs/${M}/${SLUG}/report.md`);
    expect(report).toContain('| Mutation score, before | 88%');
    expect(report).toContain('| Mutation score, after  | 90%');
  });

  it('the safety net must pass on the unchanged code', async () => {
    install('migration');
    const run = engine();
    run.startRun('migration', {goal: 'x'});
    run.setOutput('slug', SLUG);
    doc(M, 'scope', SCOPE);
    run.setOutput('has_ui', false);
    await advanceTo(run, 'investigate');
    doc(
      M,
      'investigation',
      sections([
        'How it works today',
        'Relevant code',
        'Constraints',
        'Unknowns',
      ])
    );
    run.addEvidence({kind: 'investigation', summary: 'looked'});
    await advanceTo(run, 'research');
    doc(M, 'research', RESEARCH);
    run.addEvidence({kind: 'research', summary: 'read'});
    await advanceTo(run, 'impact');
    doc(
      M,
      'impact',
      sections([
        'Files and modules touched',
        'Behaviour that changes',
        'Risks',
        'Data and migrations',
        'Rollback',
      ])
    );
    run.setOutput('risk', 'low');
    await advanceTo(run, 'safety-net');
    doc(
      M,
      'tests',
      sections(['Unit', 'Integration', 'End to end', 'Already covered'], 'B-1')
    );
    run.addEvidence({kind: 'test-run', summary: 'ran'});
    const message = await refusal(run);
    // A behaviour with no test, and tests that do not pass on the old code.
    expect(message).toMatch(/tests\.md does not mention B-2 from .*scope\.md/);
    expect(message).toMatch(
      /failed \(exit \d+\)\. Fix the code, not the tests/
    );
  });

  it.each([
    [
      'is missing',
      undefined,
      /set the "mutation_score" output to the mutation score/,
    ],
    ['is too low', 62, /the mutation score is 62%, and 80% is required/],
    [
      'is not a percentage',
      140,
      /"mutation_score" is 140, which is not a percentage/,
    ],
  ])(
    'nothing is moved while the mutation score %s',
    async (_label, score, message) => {
      install('migration');
      const run = engine();
      await toMutation(run);
      doc(M, 'mutation', MUTATION);
      run.addEvidence({kind: 'mutation', summary: 'ran'});
      if (score !== undefined) run.setOutput('mutation_score', score);
      expect(await refusal(run)).toMatch(message);
      expect(run.status().phase?.id).toBe('mutation');
    }
  );

  it('the mutation report must say how the score was measured', async () => {
    install('migration');
    const run = engine();
    await toMutation(run);
    run.setOutput('mutation_score', 95);
    run.addEvidence({kind: 'mutation', summary: 'ran'});
    expect(await refusal(run)).toMatch(/mutation\.md does not exist/);
    doc(M, 'mutation', sections(['Tool and command', 'Score']));
    expect(await refusal(run)).toMatch(/add a "## Surviving mutants" section/);
  });

  it('a migration that leaves the tests weaker than before is sent back', async () => {
    install('migration');
    const run = engine();
    await toMutation(run);
    doc(M, 'mutation', MUTATION);
    run.setOutput('mutation_score', 92);
    run.addEvidence({kind: 'mutation', summary: 'ran'});
    await advanceTo(run, 'plan');
    doc(M, 'plan', plan('B', false, UNITS('B'), 'OPT-1 OPT-2 OPT-3'));
    await advanceTo(run, 'plan-audit');
    doc(
      M,
      'plan-audit',
      sections(
        ['Scope coverage', 'Safety of the steps', 'Findings', 'Verdict'],
        'B-1, B-2'
      )
    );
    run.addEvidence({kind: 'plan-audit', summary: 'checked the plan'});
    run.setOutput('plan_verdict', 'pass');
    await advanceTo(run, 'migrate');
    doc(M, 'plan', plan('B', true, UNITS('B'), 'OPT-1 OPT-2 OPT-3'));
    run.setOutput('summary', 'Moved.');
    await advanceTo(run, 'run-tests');
    run.addEvidence({kind: 'test-run', summary: 'passed'});
    run.setOutput('mutation_score_after', 84);
    expect(await refusal(run)).toMatch(
      /the mutation score fell from 92% \("mutation_score"\) to 84%/
    );
  });

  it('the tech-debt flow is built the same way, with a refactor phase', () => {
    install('tech-debt');
    const phases = loadProject(root)
      .loops.get('tech-debt')
      ?.phases.map(phase => phase.id);
    expect(phases).toEqual([
      'scope',
      'investigate',
      'research',
      'impact',
      'safety-net',
      'mutation',
      'plan',
      'plan-audit',
      'refactor',
      'run-tests',
      'review',
      'security',
      'accessibility',
      'verify',
      'audit',
      'ship',
    ]);
    expect(read('.looprig/skills/looprig-tech-debt-scope/SKILL.md')).toContain(
      '## Why now'
    );
    expect(read('.looprig/loops/tech-debt.json')).toContain('"area": "debt"');
  });
});

// -------------------------------------------------------- product-idea run
describe('the product-idea flow, run', () => {
  const P = 'products';

  it('takes an idea to a human decision without touching code', async () => {
    install('product-idea');
    const run = engine();
    run.startRun('product-idea', {goal: 'Trail condition reports for runners'});
    run.setOutput('slug', SLUG);
    doc(
      P,
      'idea',
      sections([
        'The idea',
        'Who has the problem',
        'What they do today',
        'Why now',
      ])
    );
    await advanceTo(run, 'problem');

    doc(
      P,
      'problem',
      sections(['Problem statement', 'Users', 'Evidence', 'Assumptions'], 'A-1')
    );
    expect(await refusal(run)).toMatch(
      /it has 1 A item\(s\) and needs at least 2/
    );
    doc(
      P,
      'problem',
      sections(
        ['Problem statement', 'Users', 'Evidence', 'Assumptions'],
        'A-1 A-2'
      )
    );
    await advanceTo(run, 'research');

    doc(P, 'research', RESEARCH);
    run.addEvidence({kind: 'research', summary: 'three alternatives'});
    await advanceTo(run, 'solution');

    const SOLUTION = [
      'Value proposition',
      'How it works',
      'What makes it different',
      'Not doing',
    ];
    doc(P, 'solution', sections(SOLUTION, 'Against OPT-1 and OPT-2.'));
    expect(await refusal(run)).toMatch(/solution\.md does not mention OPT-3/);
    doc(P, 'solution', sections(SOLUTION, 'Against OPT-1, OPT-2 and OPT-3.'));
    await advanceTo(run, 'scope');

    doc(
      P,
      'scope',
      sections(
        ['Features', 'Out of the first version', 'Success measures', 'Order'],
        'F-1 F-2'
      )
    );
    await advanceTo(run, 'risks');

    const RISKS = [
      'Riskiest assumptions',
      'Feasibility',
      'Costs',
      'Order of testing',
    ];
    doc(P, 'risks', sections(RISKS, 'A-1'));
    expect(await refusal(run)).toMatch(/risks\.md does not mention A-2/);
    doc(P, 'risks', sections(RISKS, 'A-1 A-2'));
    await advanceTo(run, 'security');

    const SECURITY = [
      'Data handled',
      'Privacy and regulation',
      'Abuse cases',
      'Security requirements',
    ];
    doc(P, 'security', sections(SECURITY));
    expect(await refusal(run)).toMatch(/number the items AB-1, AB-2/);
    doc(
      P,
      'security',
      sections(SECURITY, 'AB-1 false reports. AB-2 scraping.')
    );
    await advanceTo(run, 'brief');

    doc(
      P,
      'brief',
      sections(
        [
          'Summary',
          'Problem and users',
          'What exists',
          'Solution',
          'First version',
          'Risks',
          'Open questions',
          'Recommendation',
        ],
        'F-1 F-2'
      )
    );
    run.setOutput('recommendation', 'go');
    // The brief must carry every abuse case.
    expect(await refusal(run)).toMatch(/brief\.md does not mention AB-1, AB-2/);
    doc(
      P,
      'brief',
      sections(
        [
          'Summary',
          'Problem and users',
          'What exists',
          'Solution',
          'First version',
          'Risks',
          'Open questions',
          'Recommendation',
        ],
        'F-1 F-2. Risks: AB-1, AB-2.'
      )
    );
    await advanceTo(run, 'audit');

    doc(
      P,
      'audit',
      sections(['Consistency', 'Evidence check', 'Findings', 'Verdict'])
    );
    run.setOutput('audit_verdict', 'pass');
    // The audit may not rewrite what it audits.
    doc(P, 'brief', 'rewritten\n');
    expect(await refusal(run)).toMatch(/protected in phase "audit".*brief\.md/);
  });
});

// ------------------------------------------------------ security in a phase
describe('the security phase of a code flow', () => {
  /** Ends in the feature flow's `security` phase. */
  async function toSecurity(run: Engine): Promise<void> {
    await featureToReview(run);
    doc(F, 'review', sections(['Scope', 'Findings', 'Verdict']));
    run.addEvidence({kind: 'review', summary: 'read the diff'});
    run.setOutput('review_verdict', 'approve');
    await advanceTo(run, 'security');
  }
  const REVIEW = [
    'Threat model',
    'OWASP Top 10',
    'Scans',
    'Findings',
    'Verdict',
  ];
  const TOP_10 = 'A01 A02 A03 A04 A05 A06 A07 A08 A09 A10';
  const withScanners = (scanners: Record<string, string>): void => {
    installFlow(root, findFlow('feature', root), {
      variables: {test_command: TESTS, integration_command: TESTS, ...scanners},
    });
  };

  it('requires every OWASP Top 10:2025 category to be addressed', async () => {
    install('feature');
    const run = engine();
    await toSecurity(run);
    write('CLEAN', 'x\n');
    run.addEvidence({kind: 'security-scan', summary: 'clean'});
    run.setOutput('security_verdict', 'pass');
    doc(F, 'security', sections(REVIEW, 'A01 A02 A03 A05 A06 A07 A08 A09'));
    expect(await refusal(run)).toMatch(/address A04, A10: each must be named/);
  });

  it('a scanner that reports findings fails the phase', async () => {
    install('feature');
    const run = engine();
    await toSecurity(run);
    doc(F, 'security', sections(REVIEW, TOP_10));
    run.addEvidence({kind: 'security-scan', summary: 'ran'});
    run.setOutput('security_verdict', 'pass');
    // CLEAN is absent, so the stand-in scanners exit non-zero.
    expect(await refusal(run)).toMatch(/semgrep reports findings \(exit \d+\)/);
  });

  it('"fail" sends the work back to the build', async () => {
    install('feature');
    const run = engine();
    await toSecurity(run);
    write('CLEAN', 'x\n');
    doc(F, 'security', sections(REVIEW, TOP_10));
    run.addEvidence({kind: 'security-scan', summary: 'ran'});
    run.setOutput('security_verdict', 'fail');
    await refusal(run);
    await refusal(run);
    expect(run.status().phase?.id).toBe('implement');
  });

  // Found by tracing the routes: the review's "approve" was given for code
  // that the security phase then sent back to be changed.
  it('work sent back after review is reviewed again, not passed on the old verdict', async () => {
    install('feature');
    const run = engine();
    await toSecurity(run);
    write('CLEAN', 'x\n');
    doc(F, 'security', sections(REVIEW, TOP_10));
    run.addEvidence({kind: 'security-scan', summary: 'ran'});
    run.setOutput('security_verdict', 'fail');
    await refusal(run);
    await refusal(run);
    await advanceTo(run, 'run-tests');
    run.addEvidence({kind: 'test-run', summary: 'all pass'});
    await advanceTo(run, 'review');

    // review.md is there and the verdict still says "approve".
    expect(run.status().outputs['review_verdict']).toBe('approve');
    expect(await refusal(run)).toMatch(/"review" evidence/);
    run.addEvidence({kind: 'review', summary: 'read the new diff'});
    await advanceTo(run, 'security');
  });

  it('a scanner that is not installed is never taken as "no findings"', async () => {
    withScanners({
      sast_command: 'looprig-no-such-scanner-xyz --error .',
      sca_command: '',
      secrets_command: '',
    });
    const run = engine();
    await toSecurity(run);
    doc(F, 'security', sections(REVIEW, TOP_10));
    run.addEvidence({kind: 'security-scan', summary: 'ran'});
    run.setOutput('security_verdict', 'pass');
    const message = await refusal(run);
    expect(message).toMatch(/semgrep is not installed, or not on the PATH/);
    expect(message).toMatch(
      /Not run, by the loop file's choice: trivy, gitleaks/
    );
  });

  it('a person may do without the scanners by clearing their commands', async () => {
    withScanners({sast_command: '', sca_command: '', secrets_command: ''});
    const run = engine();
    await toSecurity(run);
    doc(F, 'security', sections(REVIEW, TOP_10));
    run.addEvidence({kind: 'security-scan', summary: 'no scanners set'});
    run.setOutput('security_verdict', 'pass');
    await advanceTo(run, 'accessibility');
  });

  it('the default commands are Semgrep, Trivy and Gitleaks', () => {
    installFlow(root, findFlow('feature', root));
    const loop = read('.looprig/loops/feature.json');
    expect(loop).toContain(
      'semgrep scan --config p/default --error --metrics=off .'
    );
    expect(loop).toContain(
      'trivy fs --scanners vuln,secret,misconfig --severity HIGH,CRITICAL --exit-code 1 --no-progress .'
    );
    expect(loop).toContain('gitleaks dir .');
  });
});

// ------------------------------------------------------ accessibility phase
describe('the accessibility phase', () => {
  const F = 'features';

  /** Ends in the feature flow's `accessibility` phase; the work has a UI. */
  async function toAccessibility(run: Engine): Promise<void> {
    await featureToReview(run);
    doc(F, 'review', sections(['Scope', 'Findings', 'Verdict']));
    run.addEvidence({kind: 'review', summary: 'read the diff'});
    run.setOutput('review_verdict', 'approve');
    await advanceTo(run, 'security');
    doc(
      F,
      'security',
      sections(
        ['Threat model', 'OWASP Top 10', 'Scans', 'Findings', 'Verdict'],
        'A01 A02 A03 A04 A05 A06 A07 A08 A09 A10 each checked.'
      )
    );
    run.addEvidence({kind: 'security-scan', summary: 'clean'});
    run.setOutput('security_verdict', 'pass');
    write('CLEAN', 'no findings\n');
    await advanceTo(run, 'accessibility');
  }
  const withTool = (command: string): void => {
    installFlow(root, findFlow('feature', root), {
      variables: {...testVariables('feature'), accessibility_command: command},
    });
  };

  it('work with an interface needs the document, the verdict and the record', async () => {
    install('feature');
    const run = engine();
    await toAccessibility(run);
    const message = await refusal(run);
    expect(message).toMatch(/accessibility\.md does not exist/);
    expect(message).toMatch(/"accessibility_verdict" output is not set/);
    expect(message).toMatch(/accessibility-check/);
    await accessible(run, F, 'verify');
  });

  it('the tool the loop file names is run, and its violations fail the phase', async () => {
    withTool(printFile('A11Y-CLEAN'));
    const run = engine();
    await toAccessibility(run);
    doc(F, 'accessibility', sections(ACCESSIBILITY));
    run.addEvidence({kind: 'accessibility-check', summary: 'ran'});
    run.setOutput('accessibility_verdict', 'pass');
    // A11Y-CLEAN is absent, so the stand-in tool exits non-zero.
    expect(await refusal(run)).toMatch(
      /reports accessibility violations \(exit \d+\)\. Fix each one in the interface\. Do not switch a rule off/
    );
    write('A11Y-CLEAN', 'no violations\n');
    const passed = await gateOf(run, 'custom:accessibility-check');
    expect(passed.pass, passed.message).toBe(true);
    expect(passed.evidence).toMatchObject({basis: 'command', code: 0});
  });

  it('without a tool in the loop file, the gate says the check rests on the agent', async () => {
    install('feature');
    const run = engine();
    await toAccessibility(run);
    const result = await gateOf(run, 'custom:accessibility-check');
    expect(result.pass).toBe(true);
    expect(result.message).toMatch(/rests on the agent's word/);
    expect(result.evidence).toMatchObject({basis: 'report'});
  });

  it('a tool that is not installed is never taken as "no violations"', async () => {
    withTool('looprig-no-such-a11y-tool-xyz http://localhost');
    const run = engine();
    await toAccessibility(run);
    const result = await gateOf(run, 'custom:accessibility-check');
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(
      /The accessibility tool is not installed, or not on the PATH/
    );
  });

  it('"fail" sends the work back to the build', async () => {
    install('feature');
    const run = engine();
    await toAccessibility(run);
    doc(F, 'accessibility', sections(ACCESSIBILITY));
    run.addEvidence({kind: 'accessibility-check', summary: 'ran'});
    run.setOutput('accessibility_verdict', 'fail');
    await refusal(run);
    await refusal(run);
    expect(run.status().phase?.id).toBe('implement');
  });

  it('work with no interface passes on "not-applicable" and a record, with no document', async () => {
    install('feature');
    write(
      '.looprig/loops/quiet.json',
      JSON.stringify({
        name: 'quiet',
        phases: [
          {
            id: 'accessibility',
            outputs: {
              slug: {type: 'string'},
              has_ui: {type: 'boolean'},
              accessibility_verdict: {
                enum: ['pass', 'fail', 'not-applicable'],
              },
            },
            gates: loadProject(root)
              .loops.get('feature')
              ?.phases.find(phase => phase.id === 'accessibility')
              // Declaring the outputs above adds the gates that want them set.
              ?.gates.filter(gate => gate.type !== 'output'),
          },
        ],
      })
    );
    const run = engine();
    run.startRun('quiet', {goal: 'Change a background job'});
    run.setOutput('slug', SLUG);
    // Not recorded yet: nothing can be assumed either way.
    expect(await refusal(run)).toMatch(
      /Whether this work has a user interface is not recorded/
    );
    run.setOutput('has_ui', false);
    run.setOutput('accessibility_verdict', 'not-applicable');
    expect(await refusal(run)).toMatch(/accessibility-check/);
    run.addEvidence({
      kind: 'accessibility-check',
      summary: 'No user interface',
    });
    // The loop has this one phase, so passing it ends the run.
    const advanced = await run.advance();
    expect(advanced.outcome).toBe('completed');
    if (advanced.outcome === 'completed') {
      expect(advanced.results.map(result => result.message).join(' ')).toMatch(
        /No user interface, so there is nothing to check/
      );
    }
    expect(exists(`docs/${F}/${SLUG}/accessibility.md`)).toBe(false);
  });
});

// ------------------------------------------------------------ security run
describe('the security flow, run', () => {
  const S = 'security';
  const TOP_10 = 'A01 A02 A03 A04 A05 A06 A07 A08 A09 A10';
  const SCOPE = [
    'Target',
    'Assets',
    'Trust boundaries',
    'ASVS level',
    'Out of scope',
  ];
  const OWASP = ['Method', 'Top 10 review', 'ASVS checks', 'Notes for triage'];
  const FINDINGS = [
    'Summary',
    'Findings',
    'Threats',
    'False positives',
    'Accepted risks',
  ];

  /** Ends in the `scan` phase. */
  async function toScan(run: Engine, threats: string): Promise<void> {
    run.startRun('security', {goal: 'Assess the orders API'});
    run.setOutput('slug', SLUG);
    doc(S, 'scope', sections(SCOPE));
    run.setOutput('asvs_level', 'L2');
    run.setOutput('has_ui', false);
    await advanceTo(run, 'threat-model');
    doc(
      S,
      'threat-model',
      sections(['Data flow', 'Threats', 'Abuse cases'], threats)
    );
    await advanceTo(run, 'scan');
  }

  /** Ends in the `plan` phase, with `has_findings` as given. */
  async function toPlan(
    run: Engine,
    findings: string,
    hasFindings: boolean
  ): Promise<void> {
    await toScan(run, 'TM-1 TM-2');
    // Findings are expected here: a scanner that exits 1 has still run.
    doc(S, 'scans', sections(['Tools', 'Results', 'Not run']));
    run.addEvidence({kind: 'security-scan', summary: 'three findings'});
    await advanceTo(run, 'review');
    doc(S, 'owasp', sections(OWASP, TOP_10));
    await advanceTo(run, 'findings');
    doc(S, 'findings', sections(FINDINGS, findings));
    run.setOutput('has_findings', hasFindings);
    await advanceTo(run, 'plan');
  }

  async function finish(run: Engine, auditExtra: string): Promise<string> {
    doc(S, 'review', sections(['Scope', 'Findings', 'Verdict']));
    run.addEvidence({kind: 'review', summary: 'read the diff'});
    run.setOutput('review_verdict', 'approve');
    await advanceTo(run, 'audit');
    doc(
      S,
      'audit',
      sections(
        ['Coverage', 'Residual risk', 'Verdict'],
        `${TOP_10} ${auditExtra}`
      )
    );
    run.setOutput('audit_verdict', 'pass');
    await advanceTo(run, 'sign-off');
    return approveAndFinish(run, `docs/${S}/${SLUG}/report.md`);
  }

  it('with findings: plans, tests and fixes each one, then scans clean', async () => {
    install('security');
    const run = engine();
    await toPlan(
      run,
      'SEC-1 High A01. SEC-2 Medium A05. TM-1 is SEC-1; TM-2 mitigated.',
      true
    );

    doc(S, 'plan', plan('SEC', false));
    await advanceTo(run, 'tests');
    doc(S, 'tests', TESTS_DOC('SEC'));
    await advanceTo(run, 'fix');
    doc(S, 'plan', plan('SEC', true));
    write('GREEN', 'fixed\n');
    await advanceTo(run, 'rescan');

    run.addEvidence({kind: 'test-run', summary: 'all pass'});
    run.addEvidence({kind: 'security-scan', summary: 'still one finding'});
    expect(await refusal(run)).toMatch(/semgrep reports findings/);
    write('CLEAN', 'x\n');
    await advanceTo(run, 'code-review');

    const report = await finish(run, 'SEC-1 fixed. SEC-2 fixed.');
    expect(report).toContain('**ASVS level:** L2');
  });

  it('without findings: the remediation phases do not apply, and say so', async () => {
    install('security');
    write('GREEN', 'x\n');
    const run = engine();
    await toPlan(run, 'No findings. TM-1 mitigated; TM-2 mitigated.', false);

    const skipped = await run.advance();
    expect(skipped.outcome).toBe('advanced');
    if (skipped.outcome === 'advanced') {
      expect(skipped.results.map(result => result.message).join(' ')).toMatch(
        /Does not apply to this run: has_findings is false/
      );
    }
    await advanceTo(run, 'fix');
    await advanceTo(run, 'rescan');
    run.addEvidence({kind: 'test-run', summary: 'all pass'});
    run.addEvidence({kind: 'security-scan', summary: 'clean'});
    write('CLEAN', 'x\n');
    await advanceTo(run, 'code-review');
    await finish(run, 'No findings.');
  });

  it('the manual review must cover the whole Top 10, and every threat must be answered', async () => {
    install('security');
    const run = engine();
    await toScan(run, 'TM-1 TM-2');
    doc(S, 'scans', sections(['Tools', 'Results', 'Not run']));
    run.addEvidence({kind: 'security-scan', summary: 'ran'});
    await advanceTo(run, 'review');
    doc(S, 'owasp', sections(OWASP, 'A01 only'));
    expect(await refusal(run)).toMatch(
      /address A02, A03, A04, A05, A06, A07, A08, A09, A10/
    );
    doc(S, 'owasp', sections(OWASP, TOP_10));
    await advanceTo(run, 'findings');
    doc(S, 'findings', sections(FINDINGS, 'TM-1 mitigated.'));
    run.setOutput('has_findings', false);
    expect(await refusal(run)).toMatch(/findings\.md does not mention TM-2/);
  });

  it('a scanner that cannot run at all fails the scan phase', async () => {
    installFlow(root, findFlow('security', root), {
      variables: {
        test_command: TESTS,
        sast_command: 'exit 2',
        sca_command: '',
        secrets_command: '',
      },
    });
    const run = engine();
    await toScan(run, 'TM-1');
    doc(S, 'scans', sections(['Tools', 'Results', 'Not run']));
    run.addEvidence({kind: 'security-scan', summary: 'ran'});
    expect(await refusal(run)).toMatch(/semgrep failed to run \(exit 2\)/);
  });
});

// ------------------------------------------------------------------- proof
type TestStatus = 'passed' | 'failed' | 'skipped';

/** A JUnit XML report holding the given tests. */
function junit(tests: ReadonlyArray<readonly [string, TestStatus]>): string {
  const cases = tests.map(([name, status]) =>
    status === 'passed'
      ? `<testcase classname="cart" name="${name}"/>`
      : `<testcase classname="cart" name="${name}"><${status === 'failed' ? 'failure message="no"' : 'skipped'}/></testcase>`
  );
  return `<?xml version="1.0"?>\n<testsuites><testsuite name="cart">\n${cases.join('\n')}\n</testsuite></testsuites>\n`;
}

const WINDOWS = process.platform === 'win32';
/** "The test runner": writes the report the test left in SOURCE. */
const REPORTING = `${printFile('SOURCE')} > "tests.xml"`;
/** Copies a file, as a stand-in for a tool that produces one. */
const copyFile = (from: string, to: string): string =>
  WINDOWS
    ? `copy /y "${from.replaceAll('/', '\\')}" "${to.replaceAll('/', '\\')}" >nul`
    : `cp "${from}" "${to}"`;

describe('proof that the tests ran, from the report they write', () => {
  const B = 'bugs';
  const PROOF = `docs/${B}/${SLUG}/proof/tests.json`;

  async function bugToReproduce(): Promise<Engine> {
    installFlow(root, findFlow('bug', root), {
      variables: {
        ...testVariables('bug'),
        test_command: REPORTING,
        test_report: 'tests.xml',
      },
    });
    const run = engine();
    run.startRun('bug', {goal: 'Totals have fractions of a cent'});
    run.setOutput('slug', SLUG);
    doc(
      B,
      'bug',
      sections(
        [
          'Symptom',
          'Steps to reproduce',
          'Actual behaviour',
          'Expected behaviour',
          'Severity',
        ],
        '- AC-1 totals are whole cents'
      )
    );
    run.setOutput('severity', 'high');
    run.setOutput('has_ui', false);
    await advanceTo(run, 'reproduce');
    doc(
      B,
      'tests',
      sections(['Reproduction', 'Observed failure', 'Other tests'], 'AC-1')
    );
    run.addEvidence({kind: 'reproduction', summary: 'ran it'});
    return run;
  }

  async function bugToRunTests(run: Engine): Promise<void> {
    write(
      'SOURCE',
      junit([
        ['subtotal', 'passed'],
        ['whole cents', 'failed'],
        ['every percentage', 'failed'],
      ])
    );
    await advanceTo(run, 'root-cause');
    doc(
      B,
      'root-cause',
      sections([
        'Cause',
        'Why it was not caught',
        'Where else',
        'Blast radius of the fix',
      ])
    );
    run.addEvidence({kind: 'investigation', summary: 'followed the data'});
    await advanceTo(run, 'plan');
    doc(B, 'plan', plan('AC', false));
    await advanceTo(run, 'fix');
    doc(B, 'plan', plan('AC', true));
    run.setOutput('summary', 'Rounds after dividing.');
    await advanceTo(run, 'run-tests');
    run.addEvidence({kind: 'test-run', summary: 'all pass'});
  }

  it('will not delete a file that is not a test report, whatever the loop file calls it', async () => {
    const run = await bugToReproduce();
    // The report path is a person's to set, and a wrong one could name
    // anything. Here it names a file with something else in it.
    write('tests.xml', 'notes a person wants to keep\n');
    const refused = await gateOf(run, 'custom:tests-run');
    expect(refused.pass).toBe(false);
    expect(refused.message).toMatch(
      /tests\.xml exists and is not a test report, so looprig will not delete it/
    );
    expect(read('tests.xml')).toBe('notes a person wants to keep\n');
  });

  it('reads a JUnit report whose names hold ">" and whose output holds "<failure"', async () => {
    const run = await bugToReproduce();
    write(
      'SOURCE',
      [
        '<testsuites><testsuite name="cart">',
        // An attribute may hold ">", in either kind of quote.
        '<testcase classname="cart" name="total > 0 fails"><failure/></testcase>',
        "<testcase classname='cart' name='a > b'/>",
        // What a passing test printed says nothing about how it ended.
        '<testcase classname="cart" name="prints"><system-out><![CDATA[<failure> and </testcase>]]></system-out></testcase>',
        '</testsuite></testsuites>',
      ].join('\n')
    );
    const red = await gateOf(run, 'custom:tests-run');
    expect(red.pass, red.message).toBe(true);
    expect(red.evidence).toMatchObject({passed: 2, failed: 1, skipped: 0});
    expect(red.message).toContain('cart › total > 0 fails');
    expect(read(PROOF)).not.toContain('prints');
  });

  it('a crash is not a failing test, and neither is a suite that passes', async () => {
    const run = await bugToReproduce();
    // The command fails and writes no report worth the name: nothing ran.
    const crashed = await gateOf(run, 'custom:tests-run');
    expect(crashed.pass).toBe(false);
    expect(crashed.message).toMatch(
      /exited 1, and tests\.xml is not a test report looprig can read[\s\S]*Without the report nothing is proven either way/
    );
    write(
      'SOURCE',
      junit([
        ['subtotal', 'passed'],
        ['whole cents', 'passed'],
      ])
    );
    expect(await refusal(run)).toMatch(
      /all 2 test\(s\) in tests\.xml pass, but the work is not done yet/
    );
  });

  it('records which tests failed, and says so with the report’s hash', async () => {
    const run = await bugToReproduce();
    write(
      'SOURCE',
      junit([
        ['subtotal', 'passed'],
        ['whole cents', 'failed'],
        ['every percentage', 'failed'],
        ['later', 'skipped'],
      ])
    );
    const red = await gateOf(run, 'custom:tests-run');
    expect(red.pass).toBe(true);
    expect(red.message).toMatch(
      /2 test\(s\) fail, as they should before the work is done: cart › whole cents; cart › every percentage\. Recorded in docs\/bugs\/csv-export\/proof\/tests\.json/
    );
    expect(red.evidence).toMatchObject({
      basis: 'report',
      format: 'junit',
      passed: 1,
      failed: 2,
      skipped: 1,
      recordedRed: 2,
    });
    expect(red.evidence['sha256']).toMatch(/^[0-9a-f]{64}$/);
    expect(read(PROOF)).toContain('"cart › every percentage"');
    expect(run.status().phase?.id).toBe('root-cause');
  });

  it('the record cannot be edited once it is written', async () => {
    const run = await bugToReproduce();
    write('SOURCE', junit([['whole cents', 'failed']]));
    await advanceTo(run, 'root-cause');
    doc(
      B,
      'root-cause',
      sections([
        'Cause',
        'Why it was not caught',
        'Where else',
        'Blast radius of the fix',
      ])
    );
    run.addEvidence({kind: 'investigation', summary: 'followed the data'});
    const recorded = read(PROOF);
    write(PROOF, '{"red": {"tests": []}}\n');
    expect(await refusal(run)).toMatch(
      /protected[\s\S]*docs\/bugs\/csv-export\/proof\/tests\.json/
    );
    write(PROOF, recorded);
    await advanceTo(run, 'plan');
  });

  it('green needs the same tests to pass: one deleted, skipped or renamed is named', async () => {
    const run = await bugToReproduce();
    await bugToRunTests(run);

    // Everything in the report passes, but a test that had to pass is gone.
    write(
      'SOURCE',
      junit([
        ['subtotal', 'passed'],
        ['whole cents', 'passed'],
      ])
    );
    const deleted = await gateOf(run, 'custom:tests-run');
    expect(deleted.pass).toBe(false);
    expect(deleted.message).toMatch(
      /1 test\(s\) that failed before the work was done are not passing now \(failed, skipped, renamed or deleted\): cart › every percentage/
    );
    expect(deleted.evidence).toMatchObject({redThenGreen: 1});

    write(
      'SOURCE',
      junit([
        ['subtotal', 'passed'],
        ['whole cents', 'passed'],
        ['every percentage', 'skipped'],
      ])
    );
    expect(await refusal(run)).toMatch(
      /are not passing now[\s\S]*cart › every percentage/
    );
  });

  it('green with every recorded test passing is proof, and says how many', async () => {
    const run = await bugToReproduce();
    await bugToRunTests(run);
    write(
      'SOURCE',
      junit([
        ['subtotal', 'passed'],
        ['whole cents', 'passed'],
        ['every percentage', 'passed'],
      ])
    );
    const green = await gateOf(run, 'custom:tests-run');
    expect(green.pass).toBe(true);
    expect(green.message).toMatch(
      /3 test\(s\) passed, 0 skipped, none failed\. All 2 test\(s\) that failed before the work was done now pass\./
    );
    expect(green.evidence).toMatchObject({
      basis: 'report',
      passed: 3,
      failed: 0,
      redThenGreen: 2,
    });
    expect(run.status().phase?.id).toBe('review');
  });

  // The run a real model could not finish: its review found that no test
  // pinned the corrected value, and no phase let it add one.
  it('a review that asks for a missing test can be satisfied, and the first proof still holds', async () => {
    const run = await bugToReproduce();
    await bugToRunTests(run);
    const fixed = [
      ['subtotal', 'passed'],
      ['whole cents', 'passed'],
      ['every percentage', 'passed'],
    ] as const;
    write('SOURCE', junit(fixed));
    await advanceTo(run, 'review');
    // "changes" must number what has to change.
    doc(B, 'review', sections(['Scope', 'Findings', 'Verdict']));
    run.addEvidence({kind: 'review', summary: 'read the diff'});
    run.setOutput('review_verdict', 'changes');
    expect(await refusal(run)).toMatch(/number the items R-1, R-2/);
    doc(
      B,
      'review',
      sections(
        ['Scope', 'Findings', 'Verdict'],
        '| R-1 | Important | test/cart.test.js | nothing pins 849 | add a test |'
      )
    );
    run.addEvidence({kind: 'review', summary: 'read the diff'});
    run.setOutput('review_verdict', 'changes');
    await refusal(run);
    expect(run.status().phase?.id).toBe('reproduce');

    // The missing test is added. It passes at once, because the fix exists.
    write('SOURCE', junit([...fixed, ['total is 849', 'passed']]));
    run.addEvidence({kind: 'reproduction', summary: 'return visit: added'});
    await advanceTo(run, 'root-cause');
    run.addEvidence({kind: 'investigation', summary: 'return visit'});
    await advanceTo(run, 'plan');
    await advanceTo(run, 'fix');
    // The plan has not answered the finding, so the fix cannot pass yet:
    // work that came back does not go forward again untouched.
    expect(await refusal(run)).toMatch(
      /plan\.md does not mention R-1 from docs\/bugs\/csv-export\/review\.md/
    );
    doc(B, 'plan', plan('AC', true, undefined, 'R-1: the test was added.'));
    await advanceTo(run, 'run-tests');
    run.addEvidence({kind: 'test-run', summary: 'all pass'});

    // The test added on the way back was recorded, so it cannot be dropped
    // now that the review has been answered.
    expect(read(PROOF)).toContain('cart › total is 849');
    write('SOURCE', junit(fixed));
    expect(await refusal(run)).toMatch(
      /were in the suite when the work came back from review are not passing now[\s\S]*cart › total is 849/
    );
    write('SOURCE', junit([...fixed, ['total is 849', 'passed']]));
    const green = await gateOf(run, 'custom:tests-run');
    expect(green.pass, green.message).toBe(true);
    expect(green.evidence).toMatchObject({
      passed: 4,
      redThenGreen: 2,
      addedGreen: 4,
    });
    run.addEvidence({kind: 'review', summary: 'read the diff'});
    run.setOutput('review_verdict', 'approve');
    await advanceTo(run, 'security');
  });

  it('a return visit cannot be used to drop a test that had to pass', async () => {
    const run = await bugToReproduce();
    await bugToRunTests(run);
    write(
      'SOURCE',
      junit([
        ['subtotal', 'passed'],
        ['whole cents', 'passed'],
        ['every percentage', 'passed'],
      ])
    );
    await advanceTo(run, 'review');
    doc(B, 'review', sections(['Scope', 'Findings', 'Verdict']));
    run.addEvidence({kind: 'review', summary: 'read the diff'});
    run.setOutput('review_verdict', 'changes');
    await refusal(run);
    await refusal(run);
    run.addEvidence({kind: 'reproduction', summary: 'return visit'});
    // The record survives the return visit untouched.
    const recorded = read(PROOF);
    await advanceTo(run, 'root-cause');
    expect(read(PROOF)).toContain('cart › every percentage');
    expect(read(PROOF)).toContain('cart › whole cents');
    expect(recorded).toContain('cart › every percentage');
    run.addEvidence({kind: 'investigation', summary: 'return visit'});
    await advanceTo(run, 'plan');
    await advanceTo(run, 'fix');
    await advanceTo(run, 'run-tests');
    run.addEvidence({kind: 'test-run', summary: 'all pass'});
    write(
      'SOURCE',
      junit([
        ['subtotal', 'passed'],
        ['whole cents', 'passed'],
      ])
    );
    expect(await refusal(run)).toMatch(
      /failed before the work was done are not passing now[\s\S]*cart › every percentage/
    );
  });

  it('a run with no tests proves nothing', async () => {
    const run = await bugToReproduce();
    await bugToRunTests(run);
    fs.rmSync(path.join(root, PROOF));
    write('SOURCE', junit([]));
    const empty = await gateOf(run, 'custom:tests-run');
    expect(empty.pass).toBe(false);
    expect(empty.message).toMatch(
      /0 test\(s\) ran and at least 1 must\. A run with no tests proves nothing/
    );
    // And the missing record is itself a failure, not a pass.
    expect(empty.message).toMatch(
      /proof\/tests\.json is missing or unreadable/
    );
  });

  it.each([
    [
      'CTRF',
      'ctrf',
      {
        results: {
          tool: {name: 'any'},
          summary: {tests: 2},
          tests: [
            {name: 'whole cents', status: 'failed'},
            {name: 'subtotal', status: 'passed'},
            {name: 'later', status: 'pending'},
          ],
        },
      },
    ],
    [
      'Jest and Vitest JSON',
      'jest',
      {
        numTotalTests: 3,
        testResults: [
          {
            assertionResults: [
              {fullName: 'whole cents', status: 'failed'},
              {fullName: 'subtotal', status: 'passed'},
              {fullName: 'later', status: 'todo'},
            ],
          },
        ],
      },
    ],
    [
      'Playwright JSON',
      'playwright',
      {
        stats: {expected: 1, unexpected: 1},
        suites: [
          {
            title: 'cart.spec.ts',
            specs: [
              {title: 'whole cents', tests: [{status: 'unexpected'}]},
              {title: 'subtotal', tests: [{status: 'expected'}]},
            ],
            suites: [
              {
                title: 'later',
                specs: [{title: 'later', tests: [{status: 'skipped'}]}],
              },
            ],
          },
        ],
      },
    ],
  ])('reads %s', async (_name, format, report) => {
    const run = await bugToReproduce();
    write('SOURCE', JSON.stringify(report));
    const red = await gateOf(run, 'custom:tests-run');
    expect(red.pass, red.message).toBe(true);
    expect(red.evidence).toMatchObject({
      format,
      passed: 1,
      failed: 1,
      skipped: 1,
    });
    expect(read(PROOF)).toContain('whole cents');
  });

  it('with no report set, says the result rests on the exit code alone', async () => {
    install('bug');
    const run = engine();
    run.startRun('bug', {goal: 'Exports are corrupted by commas'});
    run.setOutput('slug', SLUG);
    doc(
      B,
      'bug',
      sections(
        [
          'Symptom',
          'Steps to reproduce',
          'Actual behaviour',
          'Expected behaviour',
          'Severity',
        ],
        '- AC-1 the file opens'
      )
    );
    run.setOutput('severity', 'high');
    run.setOutput('has_ui', false);
    await advanceTo(run, 'reproduce');
    doc(
      B,
      'tests',
      sections(['Reproduction', 'Observed failure', 'Other tests'], 'AC-1')
    );
    run.addEvidence({kind: 'reproduction', summary: 'ran it'});
    const red = await gateOf(run, 'custom:tests-run');
    expect(red.pass).toBe(true);
    expect(red.message).toContain(
      'Judged by exit code only: no report is set, so looprig cannot see which tests ran.'
    );
    expect(red.evidence).toMatchObject({basis: 'exit-code'});
    expect(exists(PROOF)).toBe(false);
  });
});

describe('work that must not change behaviour', () => {
  it('records the tests that pass before it, and requires each to pass after', () => {
    install('migration');
    const loop = loadProject(root).loops.get('migration');
    const proofs = (loop?.phases ?? []).flatMap(phase =>
      phase.gates.flatMap(gate =>
        gate.type === 'custom' &&
        gate.name === 'tests-run' &&
        // The integration command is a different suite, with no record.
        typeof gate.options['proof'] === 'string'
          ? [`${phase.id}:${gate.options['proof']}`]
          : []
      )
    );
    expect(proofs[0]).toMatch(/:record-baseline$/);
    expect(proofs.slice(1).every(p => p.endsWith(':require-green'))).toBe(true);
    expect(proofs.length).toBeGreaterThan(1);
  });
});

describe('the visual check, with a command that takes the pictures', () => {
  const F = 'features';
  const SHOTS = `docs/${F}/${SLUG}/screenshots`;

  /** A project with one phase: the feature flow's visual gate. */
  function visualProject(command: string, report = ''): Engine {
    install('feature');
    write(
      '.looprig/loops/look.json',
      JSON.stringify({
        name: 'look',
        phases: [
          {
            id: 'verify',
            outputs: {slug: {type: 'string'}, has_ui: {type: 'boolean'}},
            gates: [
              {
                type: 'custom',
                name: 'visual-check',
                options: {area: F, min: 1, command, report},
              },
            ],
          },
        ],
      })
    );
    const run = engine();
    run.startRun('look', {goal: 'See it'});
    run.setOutput('slug', SLUG);
    run.setOutput('has_ui', true);
    fs.mkdirSync(path.join(root, SHOTS), {recursive: true});
    return run;
  }

  it('counts only pictures the command wrote during this run', async () => {
    const run = visualProject(printFile('VISUAL-OK'));
    write('VISUAL-OK', 'ok\n');
    writeBytes(`${SHOTS}/earlier.png`, png(320, 240));
    // Taken long before this run.
    const earlier = new Date('2020-01-01T00:00:00Z');
    fs.utimesSync(path.join(root, SHOTS, 'earlier.png'), earlier, earlier);
    const result = await gateOf(run, 'custom:visual-check');
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(
      /has 0 that count\. 1 image\(s\) there were not written by this run of/
    );
  });

  it('a failing command fails the gate, and warns off updating baselines', async () => {
    const run = visualProject(printFile('VISUAL-OK'));
    writeBytes(`${SHOTS}/shot.png`, png(320, 240));
    const result = await gateOf(run, 'custom:visual-check');
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(
      /Visual check: .* failed \(exit 1\)\. Fix the interface\. Do not update a baseline image/
    );
  });

  it('passes on a real picture the command wrote, and records its hash', async () => {
    const run = visualProject(copyFile('SHOT.png', `${SHOTS}/orders.png`));
    const picture = png(640, 480);
    writeBytes('SHOT.png', picture);
    const result = await gateOf(run, 'custom:visual-check');
    expect(result.pass, result.message).toBe(true);
    expect(result.message).toMatch(/passed and wrote 1 screenshot\(s\)/);
    expect(result.evidence).toMatchObject({
      basis: 'command',
      code: 0,
      images: [
        {
          name: 'orders.png',
          width: 640,
          height: 480,
          sha256: crypto.createHash('sha256').update(picture).digest('hex'),
        },
      ],
    });
  });

  it('a picture put there a moment before the run is still not one the command took', async () => {
    const run = visualProject(printFile('VISUAL-OK'));
    write('VISUAL-OK', 'ok\n');
    // Written now, by hand, and not touched by the command.
    writeBytes(`${SHOTS}/by-hand.png`, png(320, 240));
    const result = await gateOf(run, 'custom:visual-check');
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(
      /has 0 that count\. 1 image\(s\) there were not written by this run of/
    );
  });

  it('a failed check in the command’s report fails the gate even at exit 0', async () => {
    const run = visualProject(
      `${copyFile('SHOT.png', `${SHOTS}/orders.png`)} && ${printFile('SOURCE')} > "visual.xml"`,
      'visual.xml'
    );
    writeBytes('SHOT.png', png(640, 480));
    write('SOURCE', junit([['orders page matches', 'failed']]));
    const result = await gateOf(run, 'custom:visual-check');
    expect(result.pass).toBe(false);
    expect(result.message).toMatch(
      /1 visual or functional check\(s\) failed: cart › orders page matches/
    );
  });
});

describe('the gates a flow installs', () => {
  // Found by running the real Semgrep on a fresh install: it scans
  // .looprig/gates/ with the rest of the repository, and a gate that built a
  // pattern from text made every project fail its own security phase.
  it('never build a pattern or run code from text, so they pass the scanners the flows run', () => {
    const gates = path.join(
      findFlow('feature', root).directory,
      '../shared/gates'
    );
    const files = fs
      .readdirSync(gates, {recursive: true, encoding: 'utf8'})
      .filter(file => file.endsWith('.mjs'));
    expect(files.length).toBeGreaterThan(8);
    for (const file of files) {
      const source = fs.readFileSync(path.join(gates, file), 'utf8');
      expect(source, file).not.toMatch(/new RegExp\(|\beval\(|new Function\(/);
    }
  });
});

describe('missingPrograms', () => {
  /** A folder to use as the whole PATH, holding the programs named. */
  function pathWith(...programs: string[]): string {
    const bin = path.join(root, 'bin');
    fs.mkdirSync(bin, {recursive: true});
    for (const program of programs) {
      fs.writeFileSync(path.join(bin, program), '');
    }
    return bin;
  }

  it('names each command whose program is not on the PATH', () => {
    expect(
      missingPrograms(
        {
          test_command: 'npm test',
          sast_command: 'semgrep scan --error .',
          sca_command: 'trivy fs .',
        },
        pathWith('trivy')
      )
    ).toEqual([
      {variable: 'test_command', program: 'npm'},
      {variable: 'sast_command', program: 'semgrep'},
    ]);
  });

  it('has nothing to say about a cleared command or a shell built-in', () => {
    expect(
      missingPrograms(
        {sast_command: '', dast_command: '   ', test_command: 'echo ok'},
        pathWith()
      )
    ).toEqual([]);
  });

  it('takes a path as given, quoted or not, and never searches for it', () => {
    const tool = path.join(pathWith(), 'my tool');
    fs.writeFileSync(tool, '');
    expect(missingPrograms({a_command: `"${tool}" --all`}, '')).toEqual([]);
    expect(
      missingPrograms({a_command: './tools/absent --all'}, pathWith())
    ).toEqual([{variable: 'a_command', program: './tools/absent'}]);
    // A relative path is looked for from the repository, where gates run.
    fs.mkdirSync(path.join(root, 'tools'));
    fs.writeFileSync(path.join(root, 'tools', 'present'), '');
    expect(
      missingPrograms({a_command: './tools/present'}, pathWith(), root)
    ).toEqual([]);
  });

  it('looks only at variables that hold a command, not a path', () => {
    expect(
      missingPrograms(
        {test_report: 'reports/tests.xml', visual_report: 'out/visual.json'},
        pathWith()
      )
    ).toEqual([]);
  });

  it('every scanner variable is one some built-in flow declares', () => {
    const declared = new Set(
      listFlows().flatMap(flow => Object.keys(flow.manifest.variables))
    );
    for (const variable of SCANNER_VARIABLES) {
      expect(declared.has(variable), variable).toBe(true);
    }
  });
});

describe('the onboard flow, run', () => {
  const NOTES = [
    'app-purpose',
    'app-architecture',
    'app-conventions',
    'app-workflow',
    'app-pitfalls',
  ];
  const NOTE =
    'It exports orders as CSV for the accounts team, from src/export.js, and nothing else.';

  /** Starts a run and takes it through the survey, to the write phase. */
  async function surveyed(): Promise<Engine> {
    install('onboard');
    const run = engine();
    run.startRun('onboard', {goal: 'Record what this application is'});
    for (const finding of ['purpose', 'layers', 'rules', 'commands', 'traps']) {
      run.addEvidence({kind: 'survey', summary: `${finding}: src/export.js`});
    }
    await advanceTo(run, 'write');
    return run;
  }

  it('takes a survey to notes a person approves, and writes no file', async () => {
    const run = await surveyed();
    for (const key of NOTES) run.writeMemory({content: NOTE, key});
    await advanceTo(run, 'confirm');

    expect((await run.advance()).outcome).toBe('escalated');
    // The person corrects a note while the run waits: it still counts as
    // written in this run, as the confirm skill says.
    run.writeMemory({content: `${NOTE} Corrected.`, key: 'app-purpose'});
    run.approveRun(undefined, {by: 'chris'});
    expect((await run.advance()).outcome).toBe('completed');
    expect(run.verifyLedger().ok).toBe(true);
    expect(run.appContext()).toBeNull();
    expect(exists('docs')).toBe(false);
  });

  it('a survey that established fewer than five things does not pass', async () => {
    install('onboard');
    const run = engine();
    run.startRun('onboard', {goal: 'Record what this application is'});
    run.addEvidence({kind: 'survey', summary: 'purpose: src/export.js'});

    expect(await refusal(run)).toContain('survey');
    expect(run.status().phase?.id).toBe('survey');
  });

  it('names each note that is not written', async () => {
    const run = await surveyed();
    run.writeMemory({content: NOTE, key: 'app-purpose'});

    const message = await refusal(run);

    expect(message).not.toContain('app-purpose');
    expect(message).toContain(
      'app-pitfalls is not written. Write it with memory_write, with key "app-pitfalls".'
    );
  });

  it('a note left over from an earlier run does not pass: this run must write it', async () => {
    install('onboard');
    const earlier = engine();
    for (const key of NOTES) earlier.writeMemory({content: NOTE, key});
    const run = await surveyed();

    const message = await refusal(run);

    expect(message).toContain('app-purpose is on record from');
    expect(message).toContain('but was not written in this run');

    for (const key of NOTES)
      run.writeMemory({content: `${NOTE} Checked.`, key});
    await advanceTo(run, 'confirm');
  });

  it('a note too short to act on does not pass', async () => {
    const run = await surveyed();
    for (const key of NOTES) run.writeMemory({content: NOTE, key});
    run.writeMemory({content: 'A web app.', key: 'app-purpose'});

    expect(await refusal(run)).toContain('app-purpose is 10 characters.');
  });
});
