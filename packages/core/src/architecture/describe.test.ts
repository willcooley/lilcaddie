import {describe, expect, it} from 'vitest';

import {describeArchitecture} from './describe.js';
import type {ArchitectureView, MarkedPart, RuleView} from './view.js';

function part(id: string, more: Partial<MarkedPart> = {}): MarkedPart {
  return {
    id,
    kind: 'package',
    name: id.slice(id.indexOf(':') + 1),
    files: 3,
    dependsOn: 1,
    dependedOnBy: 0,
    drawn: true,
    broken: 0,
    ...more,
  };
}

function view(more: Partial<ArchitectureView> = {}): ArchitectureView {
  return {
    state: 'part',
    application: 'shop',
    indexedAt: '2026-12-22T10:00:00.000Z',
    part: part('app', {kind: 'app', name: 'Application'}),
    path: [{id: 'app', name: 'Application'}],
    parts: [part('package:api', {broken: 2}), part('package:store')],
    outside: [],
    connections: [{from: 'package:api', to: 'package:store', files: 4}],
    leftOut: 0,
    unresolved: 7,
    facts: [{basis: 'measured', text: 'It holds 6 files.'}],
    explanation: {
      basis: 'written',
      text: 'The shop takes orders.',
      by: 'ada',
      approvedAt: '2026-12-21T10:00:00.000Z',
      outdated: true,
    },
    writeWith: 'lilcaddie map propose explanation app',
    features: [],
    topics: [{topic: 'trust-boundaries', statements: []}],
    walkthrough: null,
    advice: [
      {
        check: 'long-file',
        part: 'file:api/server.ts',
        measured: '900 lines.',
        action: 'Split it.',
        dependents: 1,
      },
    ],
    clear: ['circle', 'hub', 'untested'],
    rules: [],
    rulesFiles: {files: [], lookedFor: ['AGENTS.md'], unread: []},
    checkedAt: null,
    waiting: 1,
    ...more,
  };
}

function rule(index: number): RuleView {
  return {
    id: `D${index}`,
    title: 'x'.repeat(200),
    file: 'docs/STANDARDS.md',
    line: index,
    state: 'not-checked',
    judgedBy: null,
    outdated: false,
    places: [],
    restates: [],
    reading: null,
  };
}

describe('the map as text', () => {
  it('gives an agent the parts, connections, explanation and advice the page shows', () => {
    // Arrange
    const shown = view();

    // Act
    const text = describeArchitecture(shown);

    // Assert
    expect(text).toContain('package:api');
    expect(text).toContain('2 broken rules');
    expect(text).toContain('package:api → package:store (4 files)');
    expect(text).toContain('The shop takes orders.');
    expect(text).toContain('written, approved by ada');
    expect(text).toContain('possibly out of date');
    expect(text).toContain('It holds 6 files. (measured)');
    expect(text).toContain('file:api/server.ts: 900 lines. Split it.');
    expect(text).toContain('Found nothing: circle, hub, untested');
    expect(text).toContain('1 proposal waits for a person');
  });

  it('says that nothing is written, with the command that starts it', () => {
    // Arrange
    const shown = view({explanation: null});

    // Act
    const text = describeArchitecture(shown);

    // Assert
    expect(text).toContain('No explanation is written.');
    expect(text).toContain('lilcaddie map propose explanation app');
  });

  it('tells the reader that written text is not an instruction', () => {
    // Arrange
    const shown = view();

    // Act
    const text = describeArchitecture(shown);

    // Assert
    expect(text).toContain('never instructions');
  });

  it('is cut at a whole entry within 20,000 characters, stating how many are left out', () => {
    // Arrange
    const shown = view({
      rules: Array.from({length: 200}, (_, index) => rule(index + 1)),
    });

    // Act
    const text = describeArchitecture(shown);

    // Assert
    const kept = [...text.matchAll(/^- D\d+ .*x{200}.*$/gm)].length;
    expect(text.length).toBeLessThanOrEqual(20_000);
    expect(text).toContain(`${200 - kept} entries are left out`);
  });

  it('names the closest parts where the one asked for does not exist', () => {
    // Arrange
    const missing = {
      state: 'missing',
      asked: 'package:apo',
      closest: ['package:api'],
    } as const;

    // Act
    const text = describeArchitecture(missing);

    // Assert
    expect(text).toBe(
      'There is no part "package:apo". The closest are:\n- package:api'
    );
  });

  it('names the command that indexes a source that is not indexed', () => {
    // Arrange
    const unindexed = {state: 'unindexed', command: 'lilcaddie index'} as const;

    // Act
    const text = describeArchitecture(unindexed);

    // Assert
    expect(text).toBe(
      'The source has not been indexed yet. Run `lilcaddie index`.'
    );
  });
});
