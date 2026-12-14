import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {loadProject} from '@lilcaddie/core';
import {allowLongTests, clearLilCaddieEnv} from '@lilcaddie/testing';

import {installFlow, listFlows, type Flow} from './flows.js';

allowLongTests();

/** Each shipped flow with a code review, and the skill of that phase. */
const REVIEWED = [
  ['feature', 'lilcaddie-feature-review'],
  ['bug', 'lilcaddie-bug-review'],
  ['migration', 'lilcaddie-migration-review'],
  ['security', 'lilcaddie-security-code-review'],
  ['tech-debt', 'lilcaddie-tech-debt-review'],
] as const;

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-flow-method-'));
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

describe.each(REVIEWED)('the %s flow', (name, skill) => {
  it('counts a review only when the record says how it was made', () => {
    // Arrange
    installFlow(root, flowNamed(name));

    // Act
    const gates = [...(loadProject(root).loops.get(name)?.phases ?? [])]
      .flatMap(phase => phase.gates)
      .filter(gate => gate.type === 'evidence' && gate.kind === 'review');

    // Assert
    expect(gates).toHaveLength(1);
    expect(gates[0]).toMatchObject({kind: 'review', needsMethod: true});
  });

  it('tells the reviewing session to state the method, and what each one means', () => {
    // Arrange, Act
    const text = own(flowNamed(name), 'skills', skill, 'SKILL.md');

    // Assert
    expect(text).toContain('`method`');
    expect(text).toContain('`separate`');
    expect(text).toContain('`author`');
    expect(text).toContain(
      'You MUST NOT state `separate` for a review made by the session that wrote the change.'
    );
    expect(text).toContain(
      'If the list changes a finding, correct the review document and record the review again.'
    );
  });

  it('has a report that marks a review by the authoring session and shows each record’s method', () => {
    // Arrange
    installFlow(root, flowNamed(name));

    // Act
    const body = own(flowNamed(name), 'artifacts', `${name}-report.md`);

    // Assert: the installed template still parses, and its words are there.
    expect(loadProject(root).artifacts.has(`${name}-report`)).toBe(true);
    expect(body).toContain('{{#if review.author}}');
    expect(body).toContain('{{#if method}}');
    expect(body).toContain('{{made}}');
  });
});
