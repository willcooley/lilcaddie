// Generates the built-in flows: feature, bug, migration, tech-debt.
// Each flow gets a loop, a skill per phase, a start command, a report
// template and a manifest. Gates and two commands are shared.
// In the text below, § stands for a backtick.
const fs = require('fs');
const path = require('path');
const {SPECS, F: FEATURE_F} = require('./feature-specs.cjs');
const P = require('./practices.cjs');
const {
  securitySpec,
  securityLoop,
  SECURITY_VARIABLES,
} = require('./security-phase.cjs');
const {
  accessibilitySpec,
  accessibilityLoop,
  ACCESSIBILITY_VARIABLES,
} = require('./accessibility-phase.cjs');
SPECS.security = securitySpec;
SPECS.accessibility = accessibilitySpec;
// The final audit also reads the security review.
SPECS.audit.spec.read = SPECS.audit.spec.read.map(line =>
  line.replace(
    '§review.md§, §verification.md§',
    '§review.md§, §security.md§, §accessibility.md§ where there is one, §verification.md§'
  )
);

// generate.cjs says where to write: the package's flows/ folder, or a
// temporary one when it is only checking.
const FLOWS =
  process.env.LOOPRIG_FLOWS_OUT || path.join(__dirname, '..', '..', 'flows');
const tick = text => text.replaceAll('§', '`');

/**
 * Every skill and command looprig ships starts with this. They are written
 * into a person's own harness folders too, beside skills and commands of
 * theirs and of other tools, so a name such as `feature` or `bug` would
 * take one that is theirs. `out` refuses a skill or command without it.
 */
const PREFIX = 'looprig-';
/** `name` with looprig's prefix, given once. */
const named = name => (name.startsWith(PREFIX) ? name : `${PREFIX}${name}`);
/** Whether `rel` is a skill or a command whose name lacks looprig's prefix. */
function unprefixed(rel) {
  const [folder, name = ''] = rel.split('/');
  return (
    (folder === 'skills' || folder === 'commands') && !name.startsWith(PREFIX)
  );
}

function out(flow, rel, text) {
  if (unprefixed(rel)) {
    throw new Error(
      `${flow}/${rel}: a skill or command looprig ships is named ${PREFIX}<name>`
    );
  }
  // `flow` and `rel` are written in these scripts, never read from outside,
  // and the check below refuses a path that leaves the folder anyway.
  // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
  const file = path.join(FLOWS, flow, rel);
  // A flow writes inside the flows folder and nowhere else.
  if (path.relative(FLOWS, file).startsWith('..')) {
    throw new Error(`${flow}/${rel} is outside the flows folder`);
  }
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, tick(text).trimStart());
}
const list = items => items.map(item => `- ${item}`).join('\n');
const numbered = items =>
  items.map((item, i) => `${i + 1}. ${item}`).join('\n');

const ALWAYS_NOT = [
  'You MUST NOT declare this phase finished. Only §loop_advance§ decides that.',
  'You MUST NOT do the work of a later phase. Finish this one and advance.',
  'You MUST NOT change the wording of a gate, a loop file, or anything under §.looprig/§.',
  'You MUST NOT approve, reject or abort a run. Those belong to a human.',
];

/** Every skill has the same seven parts, in the same order. */
function renderSkill(flow, id, description, spec) {
  return `
---
name: ${named(`${flow}-${id}`)}
description: ${JSON.stringify(description)}
---

# ${spec.title}

${spec.purpose}

These instructions are exact. Follow every step in order. Where they say MUST
or MUST NOT, there is no exception and no judgement call.

## 1. Read first

${numbered(['Call §loop_status§. Confirm the phase is §' + id + '§. If it is not, STOP: you are using the wrong skill.', ...spec.read])}

## 2. Write

${spec.write}
${spec.template ? `\nUse exactly these headings, in this order:\n\n§§§markdown\n${spec.template.trim()}\n§§§\n` : ''}
## 3. Steps

${numbered(spec.steps)}

## 4. You MUST

${list(spec.must)}

## 5. You MUST NOT

${list([...spec.mustNot, ...ALWAYS_NOT])}

## 6. STOP and ask the user when

${list(spec.stop)}

When you stop, say what you need in one or two sentences, and end your turn.
Do not guess and continue.

## 7. Done when

The gate checks exactly this. Nothing else counts, and nothing less passes:

${list(spec.done)}

Then call §loop_advance§. If it answers "not yet", it lists what is missing:
fix exactly that and call it again. If it answers that the run moved to
another phase, call §loop_status§ and use that phase's skill.

## Handoff

${spec.handoff}
`;
}

// ------------------------------------------------------------ research spec
SPECS.research = {
  description:
    'Use when a looprig feature run is in its research phase: looking online for the popular packages and established approaches to a problem, with evidence, before anything is designed.',
  spec: {
    title: 'Research',
    purpose:
      'Look outside the repository before designing anything. Find how others solve this problem and which widely used packages already do it, so the design is chosen from real options instead of the first idea.',
    read: [
      `Read §${FEATURE_F}/spec.md§ and §${FEATURE_F}/investigation.md§.`,
      'Call §memory_recall§ with the subject of the work. An earlier session may have recorded a preference or a package to avoid.',
    ],
    write: `Exactly one file: §${FEATURE_F}/research.md§. And at least one evidence record of kind §research§.`,
    template: `
# <Feature name> — research

## Question
The one design question this research answers, in a sentence.

## Options
- **OPT-1** Write it by hand with what the repository already has. No new dependency.
- **OPT-2** Use the §csv-stringify§ package.
- **OPT-3** Use the §papaparse§ package.

## Comparison
| Option | Weekly downloads | Stars | Last release | Licence | Fits our code? | Cost of leaving later |
| ------ | ---------------- | ----- | ------------ | ------- | -------------- | --------------------- |
| OPT-1 | n/a | n/a | n/a | n/a | yes: no dependency | none |
| OPT-2 | 3.1 million | 4,100 | 2 months ago | MIT | yes: streams | low: one module |
| OPT-3 | 4.6 million | 12,900 | 14 months ago | MIT | partly: browser-first | low |

## Recommendation
OPT-2, because … . What would change this recommendation: … .

## Sources
- https://www.npmjs.com/package/csv-stringify — downloads, last release, licence. Read on <date>.
- https://github.com/adaltas/node-csv — stars, open issues, upkeep. Read on <date>.
`,
    steps: [
      'Write the one design question under "Question". If there are several, research the one that decides the most.',
      'Search online for how this problem is usually solved. Search for the approach AND for packages, in the language and framework the investigation found.',
      'Always include one option that adds NO dependency: doing it with what the repository already has. Number the options §OPT-1§, §OPT-2§, … with no gaps.',
      'For each package, open its registry page and its repository. Record: downloads, stars, the date of the last release, the licence, and whether it is still maintained. Take each number from the page, on the day you read it.',
      'For each option, read enough of its documentation to say whether it fits the code the investigation described.',
      'Fill in one row of "Comparison" per option. Write "not found" in a cell you could not establish.',
      'Write "Recommendation": the option you would choose, the reason, and what evidence would change your mind.',
      'List under "Sources" the address of every page a claim came from, with what it supports and the date you read it.',
      'Call §evidence_add§ with kind §research§, a one-line summary, and in §data§ the searches you ran and the pages you opened.',
      'If you learned a lasting fact about a package (it is unmaintained, its licence cannot be used here), call §memory_write§ with one sentence.',
      'Call §loop_advance§.',
    ],
    must: [
      'Compare at least two options, and always the no-dependency one.',
      'Give evidence of use and upkeep for every package: downloads or stars, and the date of the last release.',
      'Give the address of the page for every number and every claim.',
      'Prefer widely used, actively maintained packages. Say plainly when an option is neither.',
      'State the licence of every package.',
      ...P.RESEARCH_MUST,
      'Say what you could NOT find out.',
    ],
    mustNot: [
      'You MUST NOT state a number, a version, a date or a licence from memory. Read it from the page, today.',
      'You MUST NOT recommend a package you did not look up.',
      'You MUST NOT invent a source, or cite a page you did not open.',
      'You MUST NOT install, add or try out any package in this phase.',
      'You MUST NOT change any code.',
      'You MUST NOT make the design decision here. You recommend; a later phase decides.',
      'You MUST NOT copy text from a page. Summarize it in your own words and give the address.',
    ],
    stop: [
      'You have no way to search or read pages online. Say so. Do NOT fill the document from memory.',
      'Every option found is unmaintained, or has a licence the project cannot use.',
      'The best option needs a paid service, an account or a credential.',
    ],
    done: [
      `§${FEATURE_F}/research.md§ exists.`,
      'It has the sections "Question", "Options", "Comparison", "Recommendation", "Sources", and none is empty.',
      'It contains at least two ids of the form §OPT-<number>§.',
      'It contains at least two different web addresses.',
      'At least one evidence record of kind §research§ was added in this phase.',
    ],
    handoff:
      "Later phases read §research.md§, and one of them MUST answer every §OPT-§ id: a gate checks that each one is named, chosen or rejected. Adding a dependency is never decided here; it needs a recorded decision and the user's agreement.",
  },
};

// ------------------------------------------------------------------- flows
/** Applies a flow's wording to every string in a spec. */
function adapt(value, replacements) {
  if (typeof value === 'string') {
    return replacements.reduce(
      (text, [from, to]) => text.replaceAll(from, to),
      value
    );
  }
  if (Array.isArray(value)) return value.map(item => adapt(item, replacements));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, adapt(v, replacements)])
    );
  }
  return value;
}

const TEST_GLOBS = [
  '**/*.test.*',
  '**/*.spec.*',
  'test/**',
  'tests/**',
  '**/__tests__/**',
];

/** Gate builders for one flow: every custom gate carries the flow's docs area. */
function gatesFor(area) {
  const custom = (name, options = {}) => ({
    type: 'custom',
    name,
    options: {area, ...options},
  });
  return {
    doc: (doc, sections, extra = {}) =>
      custom('doc-complete', {doc, sections, ...extra}),
    // A gate's id must be unique in its phase, so each trace names its pair.
    trace: (from, ids, into) => ({
      ...custom('ids-traced', {from, ids, in: into}),
      id: `trace:${ids}:${from}>${into.join(',')}`,
    }),
    // Each test command has a report variable beside it. Empty means the
    // gate has only the exit code to go on, and says so.
    tests: (command, expect) =>
      custom('tests-run', {
        command,
        expect,
        report: command.replace('_COMMAND__', '_REPORT__'),
      }),
    equals: (key, equals) => ({
      type: 'custom',
      name: 'output-equals',
      options: {key, equals},
    }),
    units: (options = {}) => custom('units-isolated', options),
    tasks: () => custom('tasks-done'),
    shots: () =>
      custom('visual-check', {
        min: 1,
        command: '__VISUAL_COMMAND__',
        report: '__VISUAL_REPORT__',
      }),
    mutation: options => custom('mutation-score', options),
    security: options => custom('security-scan', options),
    accessibility: () =>
      custom('accessibility-check', {command: '__ACCESSIBILITY_COMMAND__'}),
    evidence: kind => ({type: 'evidence', kind}),
  };
}

const VARIABLES = {
  test_command: {
    description:
      "The command that runs the project's tests. Exit 0 means they pass.",
    default: 'npm test',
  },
  test_report: {
    description:
      'The report test_command writes, as a path in the repository: JUnit XML, CTRF, Jest or Vitest JSON, or Playwright JSON. With it the gates count the tests that ran, refuse a crash as a "failing test", and prove that each test which failed before the work now passes. Empty means the gates have only the exit code.',
    default: '',
  },
  integration_command: {
    description: 'The command that runs integration or end-to-end tests.',
    default: 'npm test',
  },
  integration_report: {
    description:
      'The report integration_command writes, in the same formats as test_report. Empty means exit code only.',
    default: '',
  },
  visual_command: {
    description:
      'Optional. A command that takes the screenshots of the user interface and exits non-zero on a visual difference, e.g. "npx playwright test". With it only screenshots that command writes count. Empty means the agent takes them and the gate only checks that they are real images.',
    default: '',
  },
  visual_report: {
    description:
      'The report visual_command writes, in the same formats as test_report. Empty means exit code only.',
    default: '',
  },
};

/**
 * Wires the proof that tests went from failing to passing into a loop.
 *
 * The first phase whose gate expects the tests to fail records which tests
 * those are. Every later gate that expects them to pass, on the same command,
 * requires those same tests to pass. Every phase after the recording one
 * protects the record, so it cannot be edited between the two.
 */
function withProof(phases, area) {
  const isTests = gate => gate.type === 'custom' && gate.name === 'tests-run';
  const recordAt = phases.findIndex(phase =>
    (phase.gates ?? []).some(g => isTests(g) && g.options.expect === 'fail')
  );
  // A flow that keeps behaviour as it is has no failing step. There the first
  // passing run is the record: every test that passed then must pass at the end.
  const first =
    recordAt === -1
      ? phases.findIndex(phase => (phase.gates ?? []).some(isTests))
      : recordAt;
  if (first === -1) return phases;
  const recorder = phases[first].gates.find(
    g => isTests(g) && (recordAt === -1 || g.options.expect === 'fail')
  );
  const record = recordAt === -1 ? 'record-baseline' : 'record-red';
  const proofGlob = `docs/${area}/*/proof/**`;
  return phases.map((phase, index) => {
    if (index < first) return phase;
    const gates = (phase.gates ?? []).map(gate => {
      if (!isTests(gate) || gate.options.command !== recorder.options.command) {
        return gate;
      }
      if (gate === recorder) {
        return {...gate, options: {...gate.options, proof: record}};
      }
      return gate.options.expect === 'fail'
        ? gate
        : {...gate, options: {...gate.options, proof: 'require-green'}};
    });
    return index === first
      ? {...phase, gates}
      : {...phase, protect: [...(phase.protect ?? []), proofGlob], gates};
  });
}
const MUTATION_VARIABLE = {
  mutation_command: {
    description:
      'Optional. A mutation-testing command that exits non-zero when too many mutants survive, e.g. "npx stryker run". Empty means the agent measures and records the score.',
    default: '',
  },
};

const isSuite = gate =>
  gate.type === 'custom' &&
  gate.name === 'tests-run' &&
  gate.options.command === '__TEST_COMMAND__';

/**
 * Where a review that asks for changes sends the work, or null for a flow
 * with no code review.
 *
 * A review can find that a test is missing or wrong. The build phase cannot
 * fix that, because tests are protected there, so the work goes back to the
 * phase where tests are written and comes forward again from it.
 *
 * @returns {{testsAt: number, buildAt: number, reviewAt: number} | null}
 */
function reworkRoute(phases) {
  const gates = phase => phase.loop.gates ?? [];
  const reviewAt = phases.findIndex(phase =>
    gates(phase).some(
      g => g.name === 'output-equals' && g.options.key === 'review_verdict'
    )
  );
  if (reviewAt === -1) return null;
  const redAt = phases.findIndex(phase =>
    gates(phase).some(g => isSuite(g) && g.options.expect === 'fail')
  );
  const testsAt =
    redAt === -1 ? phases.findIndex(p => gates(p).some(isSuite)) : redAt;
  const buildAt = phases.findIndex(
    phase => phase.id === phases[reviewAt].loop.onFail?.then?.goto
  );
  if (testsAt === -1 || buildAt === -1 || !(testsAt < buildAt)) return null;
  return {testsAt, buildAt, reviewAt};
}

/**
 * The first step of a skill on the way back from review, or null where the
 * phase is not on that way. § stands for a backtick.
 */
function returnStep(route, index, phase, F, phases) {
  if (route === null || index < route.testsAt || index > route.buildAt) {
    return null;
  }
  const opening =
    'RETURN VISIT. If the §review_verdict§ output is already set, the code review sent the work back, and the run is on its way forward again from the phase where tests are written.';
  const findings = `the rows under "Findings" in §${F}/review.md§`;
  const asksForEvidence = (phase.loop.gates ?? []).some(
    g => g.type === 'evidence'
  );
  const finish = asksForEvidence
    ? 'Then record the evidence this phase asks for, saying that it is a return visit and what you changed, and call §loop_advance§.'
    : 'Then call §loop_advance§.';
  // Every finding is answered in the plan, by its id: that is what the build
  // phase's gate reads. Where the plan phase is not on the way back, the
  // phase that writes tests does it.
  const answer = `Answer EVERY §R-§ id in §${F}/plan.md§: for each Critical or Important finding that needs a change to the code, add one unticked task line in the unit that owns the file, written §- [ ] T-<n> [R-<n>] <what to do> (<files>)§; for any other finding, add one line under "Review of inputs" naming its id and saying how it is dealt with, or why it is left. Change nothing else in the plan.`;
  const planOnTheWay = phases
    .slice(route.testsAt, route.buildAt)
    .some(found => found.id === 'plan');
  if (index === route.buildAt) {
    return `${opening} Read ${findings}. Do every unticked task in §plan.md§ that names an §R-§ id, inside the unit that owns each file, and tick it only when it is done. A gate checks that §plan.md§ names every §R-§ id in §review.md§. Tests are still protected here: a missing or wrong test was dealt with in an earlier phase of this return visit. Then carry on with the steps below.`;
  }
  if (index === route.testsAt) {
    return `${opening} Do ONLY this step and skip the rest. Read ${findings}. For each one that says a test is missing, weak or wrong: add or correct that test, and list it in this phase's document. On a return visit a test you add may already pass, because the code exists; that is expected, the rule against tests that pass now does not apply, and neither does the gate that needs failing tests. You still MUST NOT weaken, skip, rename or delete an existing test. If no finding concerns the tests, change no test.${planOnTheWay ? '' : ` ${answer}`} ${finish}`;
  }
  if (phase.id === 'plan') {
    return `${opening} Do ONLY this step and skip the rest. Read ${findings}. ${answer} ${finish}`;
  }
  return `${opening} Do ONLY this step and skip the rest. Read ${findings}. If one says that this phase's document or work is wrong, correct exactly that. Otherwise change nothing. ${finish}`;
}

/**
 * The phases whose verdict could go stale: a phase that passes on a verdict
 * output, and that a later phase can send the work back through. The verdict
 * stays set, so without something more the phase would pass the changed work
 * without judging it. The review is not listed; {@link withRework} sees to it.
 *
 * @returns {number[]} indices into `phases`
 */
function staleVerdictPhases(phases, route) {
  const gates = phase => (phase.loop ?? phase).gates ?? [];
  const target = (phase, index) =>
    route !== null && index === route.reviewAt
      ? phases[route.testsAt].id
      : (phase.loop ?? phase).onFail?.then?.goto;
  return phases.flatMap((phase, index) => {
    if (route !== null && index === route.reviewAt) return [];
    if (!gates(phase).some(g => g.name === 'output-equals')) return [];
    if (gates(phase).some(g => g.type === 'evidence')) return [];
    const revisited = phases.some((later, at) => {
      const to = phases.findIndex(p => p.id === target(later, at));
      return at > index && to !== -1 && to <= index;
    });
    return revisited ? [index] : [];
  });
}

/** Makes each phase of {@link staleVerdictPhases} ask for evidence per visit. */
function withFreshVerdicts(phases, stale) {
  return phases.map((phase, index) =>
    stale.includes(index) &&
    !(phase.gates ?? []).some(g => g.type === 'evidence')
      ? {
          ...phase,
          gates: [...(phase.gates ?? []), {type: 'evidence', kind: phase.id}],
        }
      : phase
  );
}

/** Applies {@link reworkRoute} to the phases of a loop. */
function withRework(phases, route) {
  if (route === null) return phases;
  return phases.map((phase, index) => {
    if (index === route.buildAt) {
      // A review that asked for changes numbered its findings. The build may
      // not pass until the plan names every one, so work that comes back
      // cannot go forward again untouched.
      const area = (phase.gates ?? []).find(g => g.options?.area)?.options.area;
      return {
        ...phase,
        gates: [
          ...(phase.gates ?? []),
          {
            type: 'custom',
            name: 'ids-traced',
            id: 'trace:R:review>plan',
            options: {
              area,
              from: 'review',
              ids: 'R',
              in: ['plan'],
              allowNone: true,
              // On the first visit there is no review yet.
              optionalSource: true,
              onlyIf: {key: 'review_verdict', equals: 'changes'},
            },
          },
        ],
      };
    }
    if (index === route.reviewAt) {
      const area = (phase.gates ?? []).find(g => g.options?.area)?.options.area;
      const gates = [
        ...(phase.gates ?? []),
        // "changes" with nothing numbered gives the build nothing to answer.
        {
          type: 'custom',
          name: 'doc-complete',
          id: 'findings-numbered',
          options: {
            area,
            doc: 'review',
            sections: [],
            ids: 'R',
            minIds: 1,
            onlyIf: {key: 'review_verdict', equals: 'changes'},
          },
        },
      ];
      return {
        ...phase,
        // A verdict outlives the code it was given for. Evidence does not:
        // it counts only for the visit it was recorded in, so work that
        // comes back through this phase is reviewed again.
        gates: gates.some(g => g.type === 'evidence' && g.kind === 'review')
          ? gates
          : [...gates, {type: 'evidence', kind: 'review'}],
        onFail: {...phase.onFail, then: {goto: phases[route.testsAt].id}},
      };
    }
    if (index < route.testsAt || index > route.reviewAt) return phase;
    // On the way back, the code exists: a test added now may pass at once.
    return {
      ...phase,
      gates: (phase.gates ?? []).map(gate =>
        isSuite(gate) && gate.options.expect === 'fail'
          ? {
              ...gate,
              // Either output shows the build has been reached: `summary`
              // is set there, `review_verdict` after it.
              options: {
                ...gate.options,
                unlessSet: ['review_verdict', 'summary'],
              },
            }
          : gate
      ),
    };
  });
}

/**
 * Puts a step before the one that calls loop_advance, so that what the gate
 * needs is recorded before the gate is asked. Last, if no step advances.
 */
function beforeAdvancing(steps, step) {
  const at = steps.findLastIndex(found => found.includes('§loop_advance§'));
  return at === -1
    ? [...steps, step]
    : [...steps.slice(0, at), step, ...steps.slice(at)];
}

/**
 * The commands a phase's gates run, as text for its skill. The tokens are
 * replaced with the project's own commands when the flow is installed, so
 * the agent need not read the loop file to learn what will be run.
 */
function commandsOf(loop) {
  return (loop.gates ?? []).flatMap(gate => {
    const options = gate.options ?? {};
    if (gate.name === 'tests-run') {
      return [`the tests, §${options.command}§`];
    }
    if (gate.name === 'visual-check') {
      return [`the screenshots, §${options.command}§`];
    }
    if (gate.name === 'security-scan') {
      return (options.tools ?? []).map(
        tool => `${tool.name}, §${tool.command}§`
      );
    }
    if (gate.name === 'accessibility-check') {
      return [`the accessibility tool, §${options.command}§`];
    }
    if (gate.name === 'mutation-score' && options.command !== undefined) {
      return [`mutation testing, §${options.command}§`];
    }
    return [];
  });
}

/**
 * Once the build has passed, no later phase may touch the tests either: the
 * suite that was reviewed is the suite that ships. A review that wants a
 * test changed sends the work back to the phase that writes them.
 */
function withTestsKept(phases, route) {
  if (route === null) return phases;
  return phases.map((phase, index) =>
    index <= route.buildAt
      ? phase
      : {
          ...phase,
          protect: [...new Set([...TEST_GLOBS, ...(phase.protect ?? [])])],
        }
  );
}

/**
 * Renders one flow.
 * @param cfg {flow, area, title, description, next, variables, replacements, phases, report}
 *   phases: [{id, base?, over?, description?, loop}] — `base` names the spec
 *   to derive the skill from; `loop` is the phase as the loop file has it.
 */
function emit(cfg) {
  const F = `docs/${cfg.area}/<slug>`;
  const replacements =
    cfg.flow === 'feature' ? [] : [[FEATURE_F, F], ...cfg.replacements];
  const route = reworkRoute(cfg.phases);
  const stale = staleVerdictPhases(cfg.phases, route);
  const phases = cfg.phases.map((phase, index) => {
    const source = phase.spec ?? SPECS[phase.base ?? phase.id];
    if (source === undefined)
      throw new Error(`${cfg.flow}: no spec for ${phase.id}`);
    const adapted = phase.spec ? source : adapt(source, replacements);
    const spec = {...adapted.spec, ...adapt(phase.over ?? {}, [['{F}', F]])};
    const first = returnStep(route, index, phase, F, cfg.phases);
    if (first !== null) {
      spec.steps = [first, ...spec.steps];
      if (index !== route.buildAt) {
        spec.done = [
          ...spec.done,
          'On a return visit (step 1), only step 1 applies: the items above that need failing tests, or work that step 1 told you to skip, do not.',
        ];
      }
    }
    const commands = commandsOf(phase.loop);
    if (commands.length > 0) {
      spec.read = [
        ...spec.read,
        `Know the commands looprig itself runs at this phase's gate. Run the same ones, so you see what the gate will see: ${commands.join('; ')}. An empty command is not run.`,
      ];
    }
    if (stale.includes(index)) {
      spec.steps = beforeAdvancing(
        spec.steps,
        `Record your judgement: call §evidence_add§ with kind §${phase.id}§ and one line saying what you checked and the verdict. A record counts only for the visit it was made in. If a later phase sends the work back and it reaches this phase again, what you judged has changed: judge it again from step 1, rewrite this phase's document, set the verdict again, and record again. You MUST NOT pass a second visit on the first visit's verdict.`
      );
      spec.done = [
        ...spec.done,
        `At least one evidence record of kind §${phase.id}§ was made during this visit to the phase.`,
      ];
    }
    if (route !== null && index === route.reviewAt) {
      const tests = cfg.phases[route.testsAt].id;
      const build = cfg.phases[route.buildAt].id;
      const next = cfg.phases[route.reviewAt + 1].id;
      spec.steps = beforeAdvancing(
        spec.steps,
        "Record the review: call §evidence_add§ with kind §review§ and one line saying what you read and the verdict. A record counts only for the visit it was made in. If a later phase sends the work back and it reaches this phase again, the code has changed: review it again from step 1, update §review.md§, and record again. You MUST NOT pass a second visit on the first visit's verdict."
      );
      spec.done = [
        ...spec.done,
        'At least one evidence record of kind §review§ was made during this visit to the phase.',
      ];
      spec.handoff = `On §approve§, the §${next}§ phase begins. On §changes§, call §loop_advance§ again: after this phase has failed twice the run returns to the §${tests}§ phase, which is the intended outcome. There a test is added or corrected for each finding that needs one; the phases after it are passed through again, and the §${build}§ phase fixes every Critical and Important finding. The suite and this review then run again.`;
    }
    const description = phase.description ?? adapted.description;
    out(
      cfg.flow,
      `skills/${named(`${cfg.flow}-${phase.id}`)}/SKILL.md`,
      renderSkill(cfg.flow, phase.id, description, spec)
    );
    return {
      id: phase.id,
      title: spec.title,
      skill: named(`${cfg.flow}-${phase.id}`),
      ...phase.loop,
    };
  });
  const loop = {
    $schema: '../schema/loop.schema.json',
    name: cfg.flow,
    description: cfg.loopDescription,
    budget: {maxIterations: 150},
    phases: withTestsKept(
      withFreshVerdicts(withRework(withProof(phases, cfg.area), route), stale),
      route
    ),
  };
  out(cfg.flow, `loops/${cfg.flow}.json`, JSON.stringify(loop, null, 2) + '\n');
  out(
    cfg.flow,
    'flow.json',
    JSON.stringify(
      {
        name: cfg.flow,
        description: cfg.description,
        include: ['../shared'],
        variables: cfg.variables,
        next: cfg.next,
      },
      null,
      2
    ) + '\n'
  );
  out(
    cfg.flow,
    `artifacts/${cfg.flow}-report.json`,
    JSON.stringify(
      {
        $schema: '../schema/artifact.schema.json',
        output: `docs/${cfg.area}/{{outputs.slug}}/report.md`,
        template: `${cfg.flow}-report.md`,
        description: `What a ${cfg.flow} run did, phase by phase, rendered from the ledger.`,
      },
      null,
      2
    ) + '\n'
  );
  out(cfg.flow, `artifacts/${cfg.flow}-report.md`, cfg.report);
  for (const [name, description, body] of cfg.commands) {
    out(
      cfg.flow,
      `commands/${named(name)}.md`,
      `\n---\ndescription: ${JSON.stringify(description)}\n---\n${body.trim()}\n`
    );
  }
}

const REPORT_TAIL = `
## Phases

{{#each phases}}- [{{state}}] {{title}}
{{#each gates}}  - {{gate}}: {{pass | passfail}} — {{message}}
{{/each}}{{/each}}
## Decisions

{{#each decisions}}- ({{source}}, {{reversibility}}, {{status}}) {{question}} → {{chosen}} — {{rationale}}
{{else}}None recorded.
{{/each}}
## Evidence

{{#each evidence}}- {{phase}} · {{kind}}: {{summary}}
{{else}}None recorded.
{{/each}}
This report is rendered from looprig's record of the run. Do not edit it: an
edited report fails its gate. Record what is missing and it is rendered again.
`;

/**
 * The step every command has before it acts: ask looprig what this
 * application is. Written once, so every command says it the same way. It is
 * a numbered list item's text; continuation lines are indented to match.
 */
const APP_CONTEXT_STEP = `Call §app_context§. It says what this application is, how it is built and
   tested, and what earlier sessions learned about it. Work from that, not
   from what such a project usually looks like.`;

/** The command that starts a flow. */
function startCommand(flow, what, firstOutputs) {
  return `
Start a looprig ${flow} run for: $ARGUMENTS

Follow these steps exactly, in order.

1. Call §loop_status§.
2. If it shows a run that is active, paused or escalated: STOP. Tell me the
   run's loop, phase and goal. Do NOT start another run. Do nothing else.
3. ${APP_CONTEXT_STEP}
4. Call §loop_start§ with §loop§ set to §${flow}§ and §goal§ set to
   ${what} above, as one sentence.
5. Read the phase that §loop_start§ returns. Load the skill it names and
   follow that skill exactly.${firstOutputs ? `\n   ${firstOutputs}` : ''}
6. When the skill says to, call §loop_advance§. Then repeat step 5 for the
   next phase.

Rules:

- You MUST use the skill named by the current phase. You MUST NOT work from
  memory of what a phase involves.
- You MUST NOT skip a phase, reorder phases, or do a later phase's work early.
- You MUST NOT work around a gate that answers "not yet". Fix what it lists.
- You MUST take what the code does as the truth. A comment, a document or a
  note from an earlier session, §app_context§ included, says what someone
  intended or believed: confirm it in the code before you rely on it.
- You MUST STOP and tell me where things stand when: looprig says a human is
  needed; a skill says to stop and ask; or you need an answer from me.
`;
}

const shipLoop = (g, flow) => ({
  instructions:
    'The work is finished and audited. Summarize it for the person who will approve it, pointing at report.md, then end your turn. Only a human approves shipping.',
  artifacts: [`${flow}-report`],
  gates: [{type: 'artifact', name: `${flow}-report`}, {type: 'approval'}],
});

// ================================================================== feature
{
  const g = gatesFor('features');
  emit({
    flow: 'feature',
    area: 'features',
    description:
      'Build a feature from an idea to shipping approval: spec, investigation, research, impact, plan, architecture, audit, tests first, build, review, verification, final audit.',
    loopDescription:
      'A feature from idea to shipping approval. Every phase leaves a document in docs/features/<slug>/ and ends at a gate.',
    next: 'Start it with: looprig start feature --goal "<the idea>"  (or /looprig-feature <the idea> in your harness)',
    variables: {
      ...VARIABLES,
      ...SECURITY_VARIABLES,
      ...ACCESSIBILITY_VARIABLES,
    },
    replacements: [],
    report: `
# {{outputs.slug}} — feature report

**Goal:** {{run.goal}}

**Run:** {{run.id}} · **Status:** {{run.status}} · **Risk:** {{outputs.risk}}

**Summary:** {{outputs.summary}}

| Verdict     |                              |
| ----------- | ---------------------------- |
| Plan audit  | {{outputs.plan_verdict}}   |
| Code review | {{outputs.review_verdict}} |
| Security    | {{outputs.security_verdict}} |
| Final audit | {{outputs.audit_verdict}}  |
${REPORT_TAIL}`,
    commands: [
      [
        'feature',
        'Start building a feature from an idea, through looprig',
        startCommand('feature', 'the idea'),
      ],
      [
        'feature-clarify',
        'Find and ask the open questions in the current feature specification',
        `
Find what is unclear in the current feature's specification, and ask me.
$ARGUMENTS

Follow these steps exactly, in order.

1. Call §loop_status§. Find the feature's folder from the §slug§ output.
2. ${APP_CONTEXT_STEP}
3. Read §idea.md§ and §spec.md§ in that folder. If §spec.md§ does not exist,
   STOP and tell me the run has not reached the specification phase.
4. Look for exactly these problems: a criterion two people would test
   differently; a missing failure case; one word used for two things; a
   choice that changes scope, security, privacy or what the user sees.
5. Choose the THREE that matter most. If there are fewer, use fewer. If there
   are none, say so and STOP.
6. Ask me those questions. For each: state the question, give two or three
   concrete answers labelled A, B, C, and say which you recommend and why.
7. STOP and wait for my answers.
8. After I answer: write each answer into §spec.md§ as acceptance criteria in
   the WHEN … THE SYSTEM SHALL … form, remove every §[NEEDS CLARIFICATION]§
   marker the answer settles, and tell me exactly which lines changed.

Rules:

- You MUST NOT ask more than three questions.
- You MUST NOT ask a question that has an obvious reasonable default. Take
  the default and list it under "Assumptions" instead.
- You MUST NOT ask a question that §app_context§ already answers.
- You MUST NOT edit any file except §spec.md§.
- You MUST NOT renumber existing §AC-§ ids. Add new ones at the end.
- You MUST NOT answer your own questions and continue.
`,
      ],
    ],
    phases: [
      {
        id: 'idea',
        loop: {
          instructions:
            'Turn the goal into a one-page idea. Choose a slug and set it as the `slug` output first: every later document lives in docs/features/<slug>/. Write idea.md there.',
          outputs: {
            slug: {
              pattern: '^[a-z][a-z0-9-]*$',
              description:
                "Short name for the feature, e.g. csv-export. It names the feature's folder.",
            },
          },
          gates: [
            g.doc('idea', [
              'Problem',
              'Who it is for',
              'Success looks like',
              'Out of scope',
            ]),
          ],
        },
      },
      {
        id: 'spec',
        loop: {
          instructions:
            'Write spec.md: what must be true when this is done, as numbered acceptance criteria (AC-1, AC-2, ...) in WHEN ... THE SYSTEM SHALL ... form. Say what, never how. Set `has_ui` to whether a person will see a change on screen.',
          outputs: {
            has_ui: {
              type: 'boolean',
              description:
                'True if the feature changes something a person sees.',
            },
          },
          gates: [
            g.doc(
              'spec',
              ['Summary', 'Acceptance criteria', 'Non-goals', 'Open questions'],
              {ids: 'AC', forbid: ['NEEDS CLARIFICATION']}
            ),
          ],
        },
      },
      {
        id: 'investigate',
        loop: {
          instructions:
            'Find out how the code works today, from the code. Write investigation.md, and record what you ran or read as evidence of kind `investigation`.',
          gates: [
            g.doc('investigation', [
              'How it works today',
              'Relevant code',
              'Constraints',
              'Unknowns',
            ]),
            g.evidence('investigation'),
          ],
        },
      },
      {id: 'research', loop: researchLoop(g)},
      {id: 'impact', loop: impactLoop(g)},
      {
        id: 'plan',
        loop: {
          instructions:
            'First review the spec, the investigation, the research and the impact analysis against each other, and write what you find. Then break the work into atomic tasks, each a checkbox line `- [ ] T-1 [AC-1] ...`, grouped into work units `### U-1 <name>` that each own their files. No file may belong to two units, so that units can be built by separate workers without overlapping. Every acceptance criterion must be covered by a task.',
          gates: [
            g.doc('plan', ['Review of inputs', 'Approach', 'Work units'], {
              ids: 'T',
            }),
            g.units(),
            g.trace('spec', 'AC', ['plan']),
          ],
        },
      },
      {
        id: 'architecture',
        loop: {
          instructions:
            'Write architecture.md: the shape of the solution, where each new file goes and why there, and the decisions behind it. Every option in research.md must be answered: chosen under Decisions, or named under Alternatives rejected with the reason. Record each real choice with decision_record, and be honest about reversibility: a one-way door waits for a human.',
          gates: [
            g.doc('architecture', [
              'Approach',
              'Components',
              'File placement',
              'Data flow',
              'Decisions',
              'Alternatives rejected',
            ]),
            g.trace('research', 'OPT', ['architecture']),
            g.units({
              placed: {doc: 'architecture', section: 'File placement'},
            }),
          ],
        },
      },
      {
        id: 'plan-audit',
        loop: {
          instructions:
            'Read-only: change no other document. Check the plan against the spec and the architecture, and write what you find in plan-audit.md. Set `plan_verdict` to `pass` only if nothing critical is open; `revise` sends the work back to planning.',
          protect: [
            'docs/features/*/spec.md',
            'docs/features/*/plan.md',
            'docs/features/*/architecture.md',
          ],
          outputs: {
            plan_verdict: {
              enum: ['pass', 'revise'],
              description: 'pass, or revise to go back to planning.',
            },
          },
          gates: [
            g.doc('plan-audit', [
              'Spec coverage',
              'Architecture conformance',
              'Findings',
              'Verdict',
            ]),
            g.trace('spec', 'AC', ['plan-audit']),
            g.equals('plan_verdict', 'pass'),
          ],
          onFail: {retry: 1, then: {goto: 'plan'}},
        },
      },
      {
        id: 'tests',
        loop: {
          instructions:
            'Write the tests before the code: Arrange, Act, Assert, and mostly unit tests, fewer integration tests, fewest end to end. List them in tests.md against the acceptance criteria. Then run them: they must FAIL, because the feature does not exist yet. Record the failing run as evidence of kind `test-run`.',
          gates: [
            g.doc('tests', ['Unit', 'Integration', 'End to end']),
            g.trace('spec', 'AC', ['tests']),
            g.tests('__TEST_COMMAND__', 'fail'),
            g.evidence('test-run'),
          ],
        },
      },
      {id: 'implement', loop: buildLoop(g, 'Build the feature', 'tests')},
      {id: 'run-tests', loop: runTestsLoop(g, 'implement')},
      {id: 'review', loop: reviewLoop(g, 'implement')},
      {id: 'security', loop: securityLoop(g, 'implement')},
      {id: 'accessibility', loop: accessibilityLoop(g, 'implement')},
      {
        id: 'verify',
        loop: verifyLoop(g, 'implement', [
          'Functional checks',
          'Visual checks',
          'Integration tests',
        ]),
      },
      {
        id: 'audit',
        loop: auditLoop(
          g,
          'feature',
          'spec',
          'AC',
          'Check the finished work against everything written before it: spec, plan, architecture, tests, review, security review and verification. Write audit.md with one row per acceptance criterion. Set `audit_verdict` to `pass` only if every criterion is met with evidence.'
        ),
      },
      {id: 'ship', loop: shipLoop(g, 'feature')},
    ],
  });
}

// ----------------------------------------------------- shared loop phases
function researchLoop(g) {
  return {
    instructions:
      'Look outside the repository before designing anything: how do others solve this, and which widely used packages already do it? Search online, compare at least two options with evidence of how well used and maintained each is, and write research.md with the page each claim comes from. Record what you searched and found as evidence of kind `research`.',
    gates: [
      g.doc(
        'research',
        ['Question', 'Options', 'Comparison', 'Recommendation', 'Sources'],
        {ids: 'OPT', minIds: 2, links: 2}
      ),
      g.evidence('research'),
    ],
  };
}
function impactLoop(g) {
  return {
    instructions:
      'Work out what this change touches before making it. Write impact.md and set `risk`.',
    outputs: {
      risk: {
        enum: ['low', 'medium', 'high'],
        description: 'How much could go wrong, judged from impact.md.',
      },
    },
    gates: [
      g.doc('impact', [
        'Files and modules touched',
        'Behaviour that changes',
        'Risks',
        'Data and migrations',
        'Rollback',
      ]),
    ],
  };
}
function buildLoop(g, verb, back) {
  return {
    instructions: `${verb} one work unit at a time, in the order plan.md gives. Where your harness has subagents, give each unit to its own subagent, restricted to that unit's files; units that do not depend on each other may run at the same time. Tick each task in plan.md only after you have checked its work. Do not edit the tests: they are protected in this phase. Set \`summary\` to one sentence saying what was done.`,
    protect: TEST_GLOBS,
    outputs: {summary: {description: 'One sentence: what was done.'}},
    gates: [g.units(), g.tasks()],
    onFail: {retry: 3, then: {goto: back}},
  };
}
function runTestsLoop(g, back, extraGates = []) {
  return {
    instructions:
      'Run the whole test suite, fresh. It must pass. Record the run as evidence of kind `test-run`, with the real output. A failure sends the work back.',
    protect: TEST_GLOBS,
    gates: [
      g.tests('__TEST_COMMAND__', 'pass'),
      g.evidence('test-run'),
      ...extraGates,
    ],
    onFail: {retry: 2, then: {goto: back}},
  };
}
function reviewLoop(g, back) {
  return {
    instructions:
      'Review the change as someone who did not write it. Write review.md with findings marked Critical, Important or Minor. Set `review_verdict` to `approve` only when no Critical or Important finding is open; `changes` sends the work back.',
    outputs: {
      review_verdict: {
        enum: ['approve', 'changes'],
        description: 'approve, or changes to send the work back.',
      },
    },
    gates: [
      g.doc('review', ['Scope', 'Findings', 'Verdict']),
      g.equals('review_verdict', 'approve'),
    ],
    onFail: {retry: 1, then: {goto: back}},
  };
}
function verifyLoop(g, back, sections, extraGates = []) {
  return {
    instructions:
      "Prove it works as a user would meet it. Run the integration tests. If the work has a user interface, take screenshots into the run folder's screenshots/ folder. Write verification.md and record what you observed as evidence of kind `verification`.",
    gates: [
      g.doc('verification', sections),
      g.tests('__INTEGRATION_COMMAND__', 'pass'),
      g.shots(),
      g.evidence('verification'),
      ...extraGates,
    ],
    onFail: {retry: 2, then: {goto: back}},
  };
}
function auditLoop(g, flow, source, ids, instructions) {
  return {
    instructions,
    artifacts: [`${flow}-report`],
    outputs: {
      audit_verdict: {
        enum: ['pass', 'fail'],
        description: 'pass only if every item is met with evidence.',
      },
    },
    gates: [
      g.doc('audit', ['Traceability', 'Deviations', 'Verdict']),
      g.trace(source, ids, ['audit']),
      g.tasks(),
      g.equals('audit_verdict', 'pass'),
    ],
    onFail: {retry: 1, then: 'escalate'},
  };
}

module.exports = {
  PREFIX,
  named,
  APP_CONTEXT_STEP,
  renderSkill,
  securityLoop,
  SECURITY_VARIABLES,
  accessibilityLoop,
  ACCESSIBILITY_VARIABLES,
  emit,
  gatesFor,
  adapt,
  startCommand,
  shipLoop,
  researchLoop,
  impactLoop,
  buildLoop,
  runTestsLoop,
  reviewLoop,
  verifyLoop,
  auditLoop,
  VARIABLES,
  MUTATION_VARIABLE,
  REPORT_TAIL,
  out,
  FLOWS,
  tick,
};
