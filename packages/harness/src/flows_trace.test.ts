import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {loadProject} from '@lilcaddie/core';
import {compileGlob} from '@lilcaddie/shared';
import {allowLongTests, clearLilCaddieEnv} from '@lilcaddie/testing';

import {installFlow, listFlows, type Flow} from './flows.js';

allowLongTests();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-flow-trace-'));
  clearLilCaddieEnv();
  fs.mkdirSync(path.join(root, '.lilcaddie'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';
const texts = (value: unknown): string[] =>
  [value].flat().filter((item): item is string => typeof item === 'string');

function filesOf(directory: string): Map<string, string> {
  const files = new Map<string, string>();
  if (!fs.existsSync(directory)) return files;
  for (const name of fs.readdirSync(directory, {
    recursive: true,
    encoding: 'utf8',
  })) {
    const file = path.join(directory, name);
    if (fs.statSync(file).isFile()) {
      files.set(name.replaceAll('\\', '/'), fs.readFileSync(file, 'utf8'));
    }
  }
  return files;
}

const READ_BY_OTHER_GATES: Readonly<Record<string, string>> = {
  'mutation-score': 'mutation',
  'bench-met': 'lessons',
};
const ALWAYS_KNOWN = new Set(['report', 'skill']);

function trace(flow: Flow): string[] {
  const name = flow.manifest.name;
  const problems: string[] = [];
  const own = filesOf(flow.directory);

  const written = [...own]
    .filter(([file]) => file !== 'flow.json')
    .map(([, content]) => content)
    .join('\n');
  const tokens = new Set(
    [...written.matchAll(/__([A-Z][A-Z0-9_]*)__/g)].map(match =>
      (match[1] ?? '').toLowerCase()
    )
  );
  const variables = Object.keys(flow.manifest.variables);
  for (const token of tokens) {
    if (!variables.includes(token)) {
      problems.push(`__${token.toUpperCase()}__ is used but is no variable`);
    }
  }
  for (const variable of variables) {
    if (!tokens.has(variable)) {
      problems.push(`variable ${variable} is declared but never used`);
    }
  }

  installFlow(root, flow);
  const loop = loadProject(root).loops.get(name);
  if (loop === undefined) return [...problems, `installs no loop "${name}"`];
  const ids = loop.phases.map(phase => phase.id);

  const outputAt = new Map<string, number>();
  const docs = new Set<string>(ALWAYS_KNOWN);
  let area = '';
  loop.phases.forEach((phase, index) => {
    for (const key of Object.keys(phase.outputs)) {
      if (!outputAt.has(key)) outputAt.set(key, index);
    }
    for (const gate of phase.gates) {
      if (gate.type !== 'custom') continue;
      area ||= text(gate.options['area']);
      for (const doc of [
        text(gate.options['doc']),
        text(gate.options['from']),
        ...texts(gate.options['in']),
        READ_BY_OTHER_GATES[gate.name] ?? '',
      ]) {
        if (doc !== '') docs.add(doc);
      }
    }
  });

  loop.phases.forEach((phase, index) => {
    const at = `phase ${phase.id}`;
    const skill = own.get(`skills/${phase.skill ?? ''}/SKILL.md`);
    if (skill === undefined) {
      problems.push(`${at}: skill "${phase.skill ?? ''}" has no SKILL.md`);
      return;
    }
    const named = (word: string): boolean => skill.includes(`\`${word}\``);

    const then = phase.onFail?.then;
    if (typeof then === 'object' && ids.indexOf(then.goto) >= index) {
      problems.push(
        `${at}: is sent back to "${then.goto}", not an earlier phase`
      );
    }

    for (const gate of phase.gates) {
      if (gate.type === 'evidence' && !named(gate.kind)) {
        problems.push(
          `${at}: a gate needs "${gate.kind}" evidence, which the skill never names`
        );
      }
      if (gate.type !== 'custom') continue;
      const options = gate.options;
      if (gate.name === 'doc-complete') {
        const doc = text(options['doc']);
        if (!skill.includes(`${doc}.md`)) {
          problems.push(
            `${at}: a gate needs ${doc}.md, which the skill never names`
          );
        }
        for (const section of texts(options['sections'])) {
          if (
            !skill.includes(`## ${section}`) &&
            !skill.includes(`"${section}"`)
          ) {
            problems.push(
              `${at}: a gate needs the section "${section}" in ${doc}.md, which the skill never names`
            );
          }
        }
        const file = `docs/${text(options['area'])}/a-run/${doc}.md`;
        for (const pattern of phase.protect) {
          if (compileGlob(pattern).test(file)) {
            problems.push(
              `${at}: must write ${doc}.md but protects ${pattern}`
            );
          }
        }
      }
      if (gate.name === 'output-equals') {
        const key = text(options['key']);
        const declared = loop.phases
          .map(found => found.outputs[key])
          .find(found => found !== undefined);
        if (declared === undefined) {
          problems.push(
            `${at}: a gate reads output "${key}", which no phase declares`
          );
        } else if (
          declared.enum !== undefined &&
          !declared.enum.some(value => value === options['equals'])
        ) {
          problems.push(
            `${at}: a gate needs ${key} to be ${JSON.stringify(options['equals'])}, which it can never be`
          );
        }
      }
      const onlyIf = options['onlyIf'];
      if (typeof onlyIf === 'object' && onlyIf !== null && 'key' in onlyIf) {
        const declaredAt = outputAt.get(text(onlyIf.key));
        const waits = options['optionalSource'] === true;
        if (declaredAt === undefined || (declaredAt > index && !waits)) {
          problems.push(
            `${at}: ${gate.name} depends on output "${text(onlyIf.key)}", which is not set by then`
          );
        }
      }
      for (const key of texts(options['unlessSet'])) {
        if ((outputAt.get(key) ?? -1) <= index) {
          problems.push(
            `${at}: ${gate.name} stands down on "${key}", which no later phase sets`
          );
        }
      }
      if (gate.name === 'visual-check' && !outputAt.has('has_ui')) {
        problems.push(
          `${at}: visual-check reads has_ui, which no phase declares`
        );
      }
    }

    for (const [key, output] of Object.entries(phase.outputs)) {
      if (!named(key)) {
        problems.push(
          `${at}: declares output "${key}", which the skill never names`
        );
      }
      for (const value of output.enum ?? []) {
        if (!named(String(value))) {
          problems.push(
            `${at}: output ${key} may be "${String(value)}", a value the skill never names`
          );
        }
      }
    }
    if (
      phase.gates.some(gate => gate.type === 'evidence') &&
      !skill.includes('evidence_add')
    ) {
      problems.push(
        `${at}: needs evidence, but the skill never names evidence_add`
      );
    }
    if (
      Object.keys(phase.outputs).length > 0 &&
      !skill.includes('output_set')
    ) {
      problems.push(`${at}: has outputs, but the skill never names output_set`);
    }

    for (const match of skill.matchAll(/`([a-z][a-z-]*)` phase/g)) {
      if (!ids.includes(match[1] ?? '')) {
        problems.push(
          `${at}: the skill names the \`${match[1] ?? ''}\` phase, which this flow does not have`
        );
      }
    }
    const mentioned = skill.matchAll(
      /`(?:docs\/[a-z-]+\/<slug>\/)?([a-z][a-z-]*)\.md`/g
    );
    for (const match of mentioned) {
      if (!docs.has(match[1] ?? '')) {
        problems.push(
          `${at}: the skill names ${match[1] ?? ''}.md, which no gate of this flow reads`
        );
      }
    }
    for (const match of skill.matchAll(/docs\/([a-z-]+)\/<slug>/g)) {
      if (area !== '' && match[1] !== area) {
        problems.push(
          `${at}: the skill names docs/${match[1] ?? ''}/, but this flow writes to docs/${area}/`
        );
      }
    }
  });

  loop.phases.forEach((phase, index) => {
    const onVerdict = phase.gates.some(
      gate => gate.type === 'custom' && gate.name === 'output-equals'
    );
    if (!onVerdict) return;
    const revisited = loop.phases.slice(index + 1).some(later => {
      const then = later.onFail?.then;
      const to = typeof then === 'object' ? ids.indexOf(then.goto) : -1;
      return to !== -1 && to <= index;
    });
    const fresh = phase.gates.some(
      gate => gate.type === 'evidence' && gate.scope === 'phase'
    );
    if (revisited && !fresh) {
      problems.push(
        `phase ${phase.id}: later phases send work back through it, yet it would pass again on its old verdict`
      );
    }
  });

  for (const [file, content] of own) {
    if (!file.startsWith('artifacts/') || !file.endsWith('.md')) continue;
    for (const match of content.matchAll(/\{\{\s*outputs\.([a-z_]+)/g)) {
      if (!outputAt.has(match[1] ?? '')) {
        problems.push(
          `${file} prints outputs.${match[1] ?? ''}, which no phase sets`
        );
      }
    }
  }
  return problems;
}

describe('every flow agrees with itself', () => {
  const flows = listFlows();

  it('there are flows to trace', () => {
    expect(flows.length).toBeGreaterThan(5);
  });

  it.each(flows.map(flow => [flow.manifest.name, flow] as const))(
    '%s: its skills say what its gates check',
    (_name, flow) => {
      expect(trace(flow)).toEqual([]);
    }
  );
});

describe('the gate that judges acceptance criteria', () => {
  const GATE = 'criteria-verifiable';

  it('is named by the feature loop’s spec phase, and by no other phase of any flow', () => {
    // Arrange
    for (const flow of listFlows()) installFlow(root, flow);

    // Act
    const named = [...loadProject(root).loops.values()].flatMap(loop =>
      loop.phases
        .filter(phase =>
          phase.gates.some(gate => gate.type === 'custom' && gate.name === GATE)
        )
        .map(phase => `${loop.name}/${phase.id}`)
    );

    // Assert
    expect(named).toEqual(['feature/spec']);
  });

  it('is shown to the agent whole: the spec skill names every kind, word and phrase it uses', () => {
    // Arrange
    const feature = listFlows().find(flow => flow.manifest.name === 'feature');
    if (feature === undefined) throw new Error('There is no feature flow.');
    installFlow(root, feature);
    const skill = fs.readFileSync(
      path.join(feature.directory, 'skills/lilcaddie-feature-spec/SKILL.md'),
      'utf8'
    );

    // Act
    const gate = loadProject(root)
      .loops.get('feature')
      ?.phases.find(phase => phase.id === 'spec')
      ?.gates.find(found => found.type === 'custom' && found.name === GATE);
    const options = gate?.type === 'custom' ? gate.options : {};
    const kinds = texts(options['kinds']);
    const listed = [
      ...texts(options['taste']),
      ...texts(options['claims']),
      ...texts(options['empty']),
    ];

    // Assert
    expect(kinds).toEqual(['test', 'command', 'hand']);
    expect(options['max']).toBe(200);
    expect(listed).toContain('fast');
    expect(listed).toContain('thread-safe');
    expect(listed).toContain('manual testing');
    expect(
      kinds.filter(kind => !skill.includes(`Verified by ${kind}:`))
    ).toEqual([]);
    expect(listed.filter(word => !skill.includes(word))).toEqual([]);
  });
});

describe('the gate that holds a verification to each criterion', () => {
  const GATE = 'criteria-verified';
  const VERIFIED = {
    feature: {from: 'spec', ids: 'AC', answer: 'Result'},
    bug: {from: 'bug', ids: 'AC', answer: 'Result'},
    migration: {from: 'scope', ids: 'B', answer: 'Same?'},
    'tech-debt': {from: 'scope', ids: 'B', answer: 'Same?'},
  } as const;

  it('is named by the verify phase of the feature, bug, migration and debt loops, and by no other phase of any flow', () => {
    // Arrange
    for (const flow of listFlows()) installFlow(root, flow);

    // Act
    const named = [...loadProject(root).loops.values()]
      .flatMap(loop =>
        loop.phases
          .filter(phase =>
            phase.gates.some(
              gate => gate.type === 'custom' && gate.name === GATE
            )
          )
          .map(phase => `${loop.name}/${phase.id}`)
      )
      .sort();

    // Assert
    expect(named).toEqual([
      'bug/verify',
      'feature/verify',
      'migration/verify',
      'tech-debt/verify',
    ]);
  });

  it.each(Object.entries(VERIFIED))(
    'reads the %s flow’s criteria where its other gates do, and the columns its skill shows',
    (name, expected) => {
      // Arrange
      const flow = listFlows().find(found => found.manifest.name === name);
      if (flow === undefined) throw new Error(`There is no ${name} flow.`);
      installFlow(root, flow);
      const skill = fs.readFileSync(
        path.join(flow.directory, `skills/lilcaddie-${name}-verify/SKILL.md`),
        'utf8'
      );

      // Act
      const gate = loadProject(root)
        .loops.get(name)
        ?.phases.find(phase => phase.id === 'verify')
        ?.gates.find(found => found.type === 'custom' && found.name === GATE);
      const options = gate?.type === 'custom' ? gate.options : {};

      // Assert
      expect({
        from: options['from'],
        ids: options['ids'],
        answer: options['answer'],
      }).toEqual(expected);
      expect(skill).toContain(`## ${String(options['section'])}`);
      expect(skill).toMatch(
        // Made of the flow's own words, in a test: nothing from outside reaches it.
        // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
        new RegExp(
          `\\| ${String(options['evidence'])} +\\| ${expected.answer.replace('?', '\\?')} +\\|`
        )
      );
    }
  );
});

describe('the gate that holds a review to the criteria first', () => {
  const GATE = 'spec-compliance';
  const REVIEWED = {
    feature: {from: 'spec', ids: 'AC'},
    bug: {from: 'bug', ids: 'AC'},
    migration: {from: 'scope', ids: 'B'},
    'tech-debt': {from: 'scope', ids: 'B'},
  } as const;

  it('is named by the review phase of the feature, task, bug, migration and debt loops, and by no other phase of any flow', () => {
    // Arrange
    for (const flow of listFlows()) installFlow(root, flow);

    // Act
    const named = [...loadProject(root).loops.values()]
      .flatMap(loop =>
        loop.phases
          .filter(phase =>
            phase.gates.some(
              gate => gate.type === 'custom' && gate.name === GATE
            )
          )
          .map(phase => `${loop.name}/${phase.id}`)
      )
      .sort();

    // Assert
    expect(named).toEqual([
      'bug/review',
      'feature/review',
      'migration/review',
      'task/review',
      'tech-debt/review',
    ]);
  });

  it('leaves the security flow’s review of its fixes in one stage', () => {
    // Arrange
    const flow = listFlows().find(found => found.manifest.name === 'security');
    if (flow === undefined) throw new Error('There is no security flow.');

    // Act
    const skill = fs.readFileSync(
      path.join(
        flow.directory,
        'skills/lilcaddie-security-code-review/SKILL.md'
      ),
      'utf8'
    );

    // Assert
    expect(skill).not.toContain('Spec compliance');
    expect(skill).not.toContain('Not reviewed');
    expect(skill).toContain('Pass 1, correctness');
  });

  it.each(Object.entries(REVIEWED))(
    'reads the %s flow’s criteria from the document its other gates trace',
    (name, source) => {
      // Arrange
      const flow = listFlows().find(found => found.manifest.name === name);
      if (flow === undefined) throw new Error(`There is no ${name} flow.`);
      installFlow(root, flow);

      // Act
      const gate = loadProject(root)
        .loops.get(name)
        ?.phases.find(phase => phase.id === 'review')
        ?.gates.find(found => found.type === 'custom' && found.name === GATE);
      const options = gate?.type === 'custom' ? gate.options : {};

      // Assert
      expect({
        from: options['from'],
        ids: options['ids'],
        section: options['section'],
        quality: options['quality'],
        skipped: options['skipped'],
        max: options['max'],
      }).toEqual({
        ...source,
        section: 'Spec compliance',
        quality: 'Code quality',
        skipped: 'Not reviewed',
        max: 200,
      });
    }
  );

  it.each(Object.entries(REVIEWED))(
    'is shown to the reviewer in the %s flow: both stages in order, the line form and "Not reviewed"',
    (name, source) => {
      // Arrange
      const flow = listFlows().find(found => found.manifest.name === name);
      if (flow === undefined) throw new Error(`There is no ${name} flow.`);
      // A flow whose reviewer works from instructions lilcaddie issues
      // tells the reviewer there; the others tell it in the review skill.
      const issued = path.join(
        flow.directory,
        `artifacts/${name}-review-instructions.md`
      );

      // Act
      const skill = fs.readFileSync(
        fs.existsSync(issued)
          ? issued
          : path.join(
              flow.directory,
              `skills/lilcaddie-${name}-review/SKILL.md`
            ),
        'utf8'
      );

      // Assert
      const compliance = skill.indexOf('## Spec compliance');
      const quality = skill.indexOf('## Code quality');
      expect(compliance).toBeGreaterThan(-1);
      expect(quality).toBeGreaterThan(compliance);
      expect(skill).toContain(`- ${source.ids}-1 met — `);
      expect(skill).toContain(`- ${source.ids}-2 not met — `);
      expect(skill).toContain('Not reviewed');
      expect(skill).toMatch(/Stage 1, spec compliance/);
      expect(skill).toMatch(/Stage 2, code quality/);
      expect(skill.indexOf('Stage 1, spec compliance')).toBeLessThan(
        skill.indexOf('Stage 2, code quality')
      );
      expect(skill).toMatch(/not met[^\n]*`changes`/);
    }
  );
});
