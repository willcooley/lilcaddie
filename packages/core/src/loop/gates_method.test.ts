import {describe, expect, it} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';

import {parseLoop, type Phase} from './definition.js';
import {
  evaluateGates,
  execCommand,
  type EvidenceRecord,
  type GateContext,
  type GateResult,
} from './gates.js';

const ROOT = process.cwd();
const CAVEAT = 'It was made by the session that wrote the work.';
const AS_REPORTED =
  'as the agent reported them: lilcaddie did not observe what they describe';

const plain = (id: number): EvidenceRecord => ({id, source: 'reported'});
const separate = (id: number): EvidenceRecord => ({
  id,
  source: 'reported',
  method: 'separate',
});
const author = (id: number): EvidenceRecord => ({
  id,
  source: 'reported',
  method: 'author',
  weak: CAVEAT,
});

function phaseOf(gate: Record<string, unknown>): Phase {
  const phase = parseLoop(
    {name: 'test', phases: [{id: 'review', gates: [gate]}]},
    'test'
  ).phases[0];
  if (phase === undefined) throw new Error('no phase');
  return phase;
}

async function judge(
  options: Record<string, unknown>,
  records: readonly EvidenceRecord[]
): Promise<GateResult> {
  const phase = phaseOf({type: 'evidence', kind: 'review', ...options});
  const context: GateContext = {
    root: ROOT,
    phase,
    exec: (command, more) => execCommand(ROOT, command, more),
    evidence: () => records,
    outputs: () => ({}),
    approvals: () => [],
    approvalProblems: () => [],
    artifact: () => null,
    phaseSnapshot: () => ({}),
    fingerprint: () => null,
    changes: () => null,
    runChanges: () => null,
    memories: () => [],
    instructions: () => null,
    wrote: () => undefined,
  };
  const [result] = await evaluateGates(context, phase.gates, {});
  if (result === undefined) throw new Error('no result');
  return result;
}

function refusal(gate: Record<string, unknown>): string {
  try {
    phaseOf(gate);
  } catch (error) {
    if (isLilCaddieError(error)) return `${error.code}: ${error.message}`;
    throw error;
  }
  return 'accepted';
}

describe('an evidence gate that is not told to need a method', () => {
  it('counts a record that states none, with the message it has always had', async () => {
    // Arrange, Act
    const result = await judge({}, [plain(1)]);

    // Assert
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: true,
      message: `1 "review" evidence record(s), ${AS_REPORTED}.`,
    });
  });

  it('says nothing more of a record made by a separate session', async () => {
    // Arrange, Act
    const result = await judge({}, [separate(1)]);

    // Assert
    expect(result.message).toBe(
      `1 "review" evidence record(s), ${AS_REPORTED}.`
    );
  });

  it('passes on a record made by the session that wrote the work, and states its caveat', async () => {
    // Arrange, Act
    const result = await judge({}, [author(1)]);

    // Assert
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: true,
      message: `1 "review" evidence record(s), ${AS_REPORTED}. Caveat: ${CAVEAT}`,
    });
  });

  it('states a caveat two records share once', async () => {
    // Arrange, Act
    const result = await judge({}, [author(1), author(2)]);

    // Assert
    expect(result.message).toBe(
      `2 "review" evidence record(s), ${AS_REPORTED}. Caveat: ${CAVEAT}`
    );
  });
});

describe('an evidence gate told to need a method', () => {
  it('counts only the records that state one', async () => {
    // Arrange, Act
    const result = await judge({needsMethod: true}, [plain(1), separate(2)]);

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['ids']).toEqual([2]);
    expect(result.message).toBe(
      `1 "review" evidence record(s), ${AS_REPORTED}.`
    );
  });

  it('counts a record of either method', async () => {
    // Arrange, Act
    const result = await judge({needsMethod: true, min: 2}, [
      separate(1),
      author(2),
    ]);

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['ids']).toEqual([1, 2]);
  });

  it('fails when records exist and none says how it was made, naming the two methods', async () => {
    // Arrange, Act
    const result = await judge({needsMethod: true}, [plain(1), plain(2)]);

    // Assert
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: false,
      message:
        'Counted 0 of 2 "review" evidence record(s) in this phase; 1 required: 2 did not say how it was made. Record it again and state the method: "separate" when a session that did not write the work made it, "author" when the session that wrote the work did.',
    });
  });

  it('fails one short of its minimum, saying how many were counted', async () => {
    // Arrange, Act
    const result = await judge({needsMethod: true, min: 2}, [
      plain(1),
      separate(2),
    ]);

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain(
      'Counted 1 of 2 "review" evidence record(s) in this phase; 2 required: 1 did not say how it was made.'
    );
  });

  it('fails with the message it has always had when no record exists at all', async () => {
    // Arrange, Act
    const result = await judge({needsMethod: true}, []);

    // Assert
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: false,
      message:
        'Found 0 "review" evidence record(s) in this phase; 1 required. Do the work, then record what you observed with the evidence_add tool (kind "review"), including the actual output.',
    });
  });
});

describe('an evidence gate told to refuse a caveat', () => {
  it('does not count a record made by the session that wrote the work, and says why', async () => {
    // Arrange, Act
    const result = await judge({rejectWeak: true}, [author(1)]);

    // Assert
    expect({pass: result.pass, message: result.message}).toEqual({
      pass: false,
      message: `Counted 0 of 1 "review" evidence record(s) in this phase; 1 required: 1 carry a caveat this gate does not accept (${CAVEAT}). Record one that does not carry it.`,
    });
  });

  it('counts the record of a separate session beside one it refuses', async () => {
    // Arrange, Act
    const result = await judge({rejectWeak: true, needsMethod: true}, [
      author(1),
      separate(2),
    ]);

    // Assert
    expect(result.pass).toBe(true);
    expect(result.evidence['ids']).toEqual([2]);
    expect(result.message).toBe(
      `1 "review" evidence record(s), ${AS_REPORTED}.`
    );
  });

  it('gives both reasons when one record has no method and another a caveat', async () => {
    // Arrange, Act
    const result = await judge({rejectWeak: true, needsMethod: true}, [
      plain(1),
      author(2),
    ]);

    // Assert
    expect(result.pass).toBe(false);
    expect(result.message).toContain(
      `1 did not say how it was made; 1 carry a caveat this gate does not accept (${CAVEAT}).`
    );
  });
});

describe('a loop file that sets the options', () => {
  it('may refuse a caveat on evidence an agent reports', () => {
    expect(refusal({type: 'evidence', kind: 'review', rejectWeak: true})).toBe(
      'accepted'
    );
  });

  it('may not need a method of a command lilcaddie ran itself', () => {
    // Arrange, Act
    const said = refusal({
      type: 'evidence',
      kind: 'test-run',
      observed: true,
      commands: ['npm test'],
      needsMethod: true,
    });

    // Assert
    expect(said).toContain('E_INVALID_DEFINITION');
    expect(said).toContain('needsMethod');
  });

  it('still may not set an exit code on evidence an agent reports', () => {
    expect(
      refusal({type: 'evidence', kind: 'review', expectExit: 0})
    ).toContain('without "observed": true');
  });

  it('may not set needsMethod to anything but true or false', () => {
    expect(
      refusal({type: 'evidence', kind: 'review', needsMethod: 'yes'})
    ).toContain('E_INVALID_DEFINITION');
  });
});
