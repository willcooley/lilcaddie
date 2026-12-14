import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {loadProject} from '@lilcaddie/core';
import {allowLongTests, clearLilCaddieEnv} from '@lilcaddie/testing';

import {installFlow, listFlows, type Flow} from './flows.js';

allowLongTests();

const GATE = 'findings-answered';

/** Each shipped flow with a code review: its review phase, that phase's skill, and where its documents are. */
const REVIEWED = [
  ['feature', 'review', 'lilcaddie-feature-review', 'features'],
  ['bug', 'review', 'lilcaddie-bug-review', 'bugs'],
  ['migration', 'review', 'lilcaddie-migration-review', 'migrations'],
  ['security', 'code-review', 'lilcaddie-security-code-review', 'security'],
  ['tech-debt', 'review', 'lilcaddie-tech-debt-review', 'tech-debt'],
] as const;

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-flow-findings-'));
  clearLilCaddieEnv();
  fs.mkdirSync(path.join(root, '.lilcaddie'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

function flowNamed(name: string): Flow {
  const flow = listFlows().find(candidate => candidate.manifest.name === name);
  if (flow === undefined) throw new Error(`no flow named ${name}`);
  return flow;
}

const own = (flow: Flow, ...parts: string[]): string =>
  fs.readFileSync(path.join(flow.directory, ...parts), 'utf8');

describe.each(REVIEWED)('the %s flow', (name, phaseId, skill) => {
  it('holds its review phase to the findings of earlier reviews', () => {
    // Arrange
    installFlow(root, flowNamed(name));

    // Act
    const phase = loadProject(root)
      .loops.get(name)
      ?.phases.find(each => each.id === phaseId);
    const gates = (phase?.gates ?? []).filter(
      gate => gate.type === 'custom' && gate.name === GATE
    );

    // Assert
    expect(gates).toHaveLength(1);
    expect(gates[0]).toMatchObject({options: {doc: 'review'}});
  });

  it('asks for it in no other phase', () => {
    // Arrange
    installFlow(root, flowNamed(name));

    // Act
    const others = (loadProject(root).loops.get(name)?.phases ?? [])
      .filter(phase => phase.id !== phaseId)
      .flatMap(phase => phase.gates)
      .filter(gate => gate.type === 'custom' && gate.name === GATE);

    // Assert
    expect(others).toEqual([]);
  });

  it('installs the gate', () => {
    // Arrange, Act
    installFlow(root, flowNamed(name));

    // Assert
    expect(
      fs.existsSync(path.join(root, '.lilcaddie', 'gates', `${GATE}.mjs`))
    ).toBe(true);
  });

  it('tells the reviewing session how an earlier finding is answered', () => {
    // Arrange, Act
    const text = own(flowNamed(name), 'skills', skill, 'SKILL.md');

    // Assert
    expect(text).toContain('## Earlier findings');
    expect(text).toContain('- R-1 closed — ');
    expect(text).toContain('`closed`');
    expect(text).toContain('`open`');
    expect(text).toContain(
      'You MUST NOT give a new finding the id of an earlier one.'
    );
  });

  it('has a report that lists the findings that sent the work back, or says none did', () => {
    // Arrange
    installFlow(root, flowNamed(name));

    // Act
    const body = own(flowNamed(name), 'artifacts', `${name}-report.md`);

    // Assert: the installed template still parses, and its words are there.
    expect(loadProject(root).artifacts.has(`${name}-report`)).toBe(true);
    expect(body).toContain('{{#each findings}}');
    expect(body).toContain('{{ending}}');
    expect(body).toContain('No review sent the work back.');
  });
});

describe('the instructions a feature reviewer is given', () => {
  it('print the earlier findings as material, inside a tag that carries the fingerprint', () => {
    // Arrange, Act
    const body = own(
      flowNamed('feature'),
      'artifacts',
      'feature-review-instructions.md'
    );

    // Assert
    expect(body).toContain('{{#if earlier.total}}');
    expect(body).toContain('<earlier-findings-{{fingerprint}}>');
    expect(body).toContain('</earlier-findings-{{fingerprint}}>');
    expect(body).toContain('{{#each earlier.findings}}');
    expect(body).toContain('## Earlier findings');
  });
});

describe('a flow with no code review', () => {
  it.each(['quick', 'spike', 'onboard'])('%s does not ask for it', name => {
    // Arrange
    installFlow(root, flowNamed(name));

    // Act
    const gates = (loadProject(root).loops.get(name)?.phases ?? [])
      .flatMap(phase => phase.gates)
      .filter(gate => gate.type === 'custom' && gate.name === GATE);

    // Assert
    expect(gates).toEqual([]);
  });
});
