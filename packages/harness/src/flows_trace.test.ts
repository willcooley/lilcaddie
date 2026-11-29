/**
 * Traces every flow looprig ships, without running it: what each phase's
 * gates check, against what that phase's skill tells the agent.
 *
 * A flow is two things that must agree. The loop file says which document,
 * sections, outputs and evidence a phase needs; the skill is how the agent
 * learns of them. When they drift apart the agent is told to read a file
 * that does not exist, or is held at a gate its instructions never
 * mentioned. `flows.test.ts` drives the flows and cannot see that, because a
 * test knows what the gates want. This test reads the two side by side.
 *
 * It was first a script, and found three real defects in the shipped flows.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {loadProject} from '@looprig/core';
import {globToRegExp} from '@looprig/shared';
import {clearLooprigEnv} from '@looprig/testing';

import {installFlow, listFlows, type Flow} from './flows.js';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-flow-trace-'));
  clearLooprigEnv();
  fs.mkdirSync(path.join(root, '.looprig'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';
const texts = (value: unknown): string[] =>
  [value].flat().filter((item): item is string => typeof item === 'string');

/** Every file under `directory`, read as text, by path relative to it. */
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

/** Documents a gate reads that no `doc-complete` gate names. */
const READ_BY_OTHER_GATES: Readonly<Record<string, string>> = {
  'mutation-score': 'mutation',
  // It measures again only when each round so far is written down there.
  'bench-met': 'lessons',
};
/** Documents every flow may name: its rendered report, and a skill file. */
const ALWAYS_KNOWN = new Set(['report', 'skill']);

/** What is wrong with one flow; empty when the flow agrees with itself. */
function trace(flow: Flow): string[] {
  const name = flow.manifest.name;
  const problems: string[] = [];
  const own = filesOf(flow.directory);

  // Variables: every token has a variable, and every variable is used.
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

  // Where each output is declared and each document first required.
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
        // A phase must be able to write what its own gate requires.
        const file = `docs/${text(options['area'])}/a-run/${doc}.md`;
        for (const pattern of phase.protect) {
          if (globToRegExp(pattern).test(file)) {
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
        // A gate may wait on a later phase's output only if it also passes
        // while that phase's document does not exist: the first visit.
        const waits = options['optionalSource'] === true;
        if (declaredAt === undefined || (declaredAt > index && !waits)) {
          problems.push(
            `${at}: ${gate.name} depends on output "${text(onlyIf.key)}", which is not set by then`
          );
        }
      }
      for (const key of texts(options['unlessSet'])) {
        // It marks a return visit, so it must come from a LATER phase.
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

    // What the skill refers to must exist in this flow.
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

  // A verdict outlives the code it was given for; evidence does not. So a
  // review that later phases can send work back through must ask for
  // evidence on every visit.
  loop.phases.forEach((phase, index) => {
    const onVerdict = phase.gates.some(
      gate => gate.type === 'custom' && gate.name === 'output-equals'
    );
    if (!onVerdict) return;
    // Sent back through: a later phase's failure lands at or before it.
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

  // The report prints only outputs that some phase sets.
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
