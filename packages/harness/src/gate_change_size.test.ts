import {fileURLToPath, pathToFileURL} from 'node:url';
import {describe, expect, it} from 'vitest';
import {z} from 'zod';

const GATE = fileURLToPath(
  new URL('../flows/shared/gates/change-size.mjs', import.meta.url)
);

const outcomeSchema = z.object({
  pass: z.boolean(),
  message: z.string(),
  evaluated: z.boolean().optional(),
  evidence: z
    .object({
      files: z.number(),
      limit: z.number(),
      sensitive: z.array(z.string()),
    })
    .optional(),
});
type Outcome = z.infer<typeof outcomeSchema>;

type Changed = readonly string[] | null;

const files = (count: number): string[] =>
  Array.from({length: count}, (_unused, index) => `src/part${index}.js`);

/** What the engine tells the gate: the phase's files, and the run's where it can. */
interface Told {
  readonly phase: Changed;
  readonly run?: Changed;
}

async function judged(
  told: Told,
  options: Record<string, unknown>
): Promise<Outcome> {
  const loaded: unknown = await import(pathToFileURL(GATE).href);
  const gate =
    typeof loaded === 'object' && loaded !== null && 'default' in loaded
      ? loaded.default
      : undefined;
  if (typeof gate !== 'function') {
    throw new Error('change-size.mjs has no default export to run.');
  }
  const context = {
    changes: () => told.phase,
    ...(told.run === undefined ? {} : {runChanges: () => told.run}),
  };
  const returned: unknown = await (
    gate as (context: unknown, gate: unknown) => unknown
  )(context, {type: 'custom', name: 'change-size', id: 'change-size', options});
  return outcomeSchema.parse(returned);
}

describe('the size gate, told to count the run', () => {
  it('counts what changed since the run began, not what this phase changed', async () => {
    // Arrange
    const told = {phase: files(3), run: files(11)};

    // Act
    const outcome = await judged(told, {since: 'run', maxFiles: 10});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evidence).toEqual({files: 11, limit: 10, sensitive: []});
    expect(outcome.message).toContain('touches 11 files');
    expect(outcome.message).toContain('at most 10');
  });

  it('passes a run of exactly the limit, and says the count is of the run', async () => {
    // Arrange
    const told = {phase: [], run: files(10)};

    // Act
    const outcome = await judged(told, {since: 'run', maxFiles: 10});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.evidence).toEqual({files: 10, limit: 10, sensitive: []});
    expect(outcome.message).toContain('10 file(s) changed since the run began');
  });

  it('leaves the run’s own page out of the count', async () => {
    // Arrange
    const told = {
      phase: [],
      run: [...files(10), 'docs/changes/plus-sign-login/change.md'],
    };

    // Act
    const outcome = await judged(told, {
      since: 'run',
      maxFiles: 10,
      ignore: ['docs/changes/'],
    });

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.evidence?.files).toBe(10);
  });

  it('takes 25 files where the loop allows 25, and stops at 26', async () => {
    // Arrange
    const options = {since: 'run', maxFiles: 25};

    // Act
    const atLimit = await judged({phase: [], run: files(25)}, options);
    const past = await judged({phase: [], run: files(26)}, options);

    // Assert
    expect(atLimit.pass).toBe(true);
    expect(past.pass).toBe(false);
    expect(past.message).toContain('touches 26 files');
    expect(past.message).toContain('at most 25');
  });

  it('names a dependency file changed in an earlier phase of the run', async () => {
    // Arrange
    const told = {phase: ['src/a.js'], run: ['src/a.js', 'package.json']};

    // Act
    const outcome = await judged(told, {since: 'run', maxFiles: 25});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evidence?.sensitive).toEqual(['package.json']);
    expect(outcome.message).toContain('This change touches package.json');
  });

  it('says that what a merge brought in is counted, when the run is too large or reaches a sensitive file', async () => {
    // Arrange
    const options = {since: 'run', maxFiles: 10};

    // Act
    const tooMany = await judged({phase: [], run: files(11)}, options);
    const sensitive = await judged(
      {phase: [], run: ['pnpm-lock.yaml']},
      options
    );
    const fits = await judged({phase: [], run: files(2)}, options);

    // Assert
    for (const outcome of [tooMany, sensitive]) {
      expect(outcome.pass).toBe(false);
      expect(outcome.message).toContain(
        'those that a merge or rebase of another branch brought into this one included'
      );
      expect(outcome.message).toContain('Do not undo the merge yourself.');
    }
    expect(fits.message).not.toContain('merge');
  });

  it('is not judged, and does not pass, when what the run changed cannot be told', async () => {
    // Arrange
    const told = {phase: files(1), run: null};

    // Act
    const outcome = await judged(told, {since: 'run', maxFiles: 10});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('since the run began');
  });

  it('counts the phase, and says so, under an engine that cannot count a run', async () => {
    // Arrange
    const told = {phase: files(3)};

    // Act
    const outcome = await judged(told, {since: 'run', maxFiles: 10});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.evidence?.files).toBe(3);
    expect(outcome.message).toContain('only this phase was counted');
  });
});

describe('the size gate, told to count something it cannot', () => {
  it('is not judged, and does not pass, when "since" is neither "phase" nor "run"', async () => {
    // Arrange
    const told = {phase: files(3), run: files(3)};

    // Act
    const outcome = await judged(told, {since: 'weekly', maxFiles: 10});

    // Assert
    expect(outcome.pass).toBe(false);
    expect(outcome.evaluated).toBe(false);
    expect(outcome.message).toContain('"since" must be "phase" or "run"');
    expect(outcome.message).toContain('"weekly"');
  });
});

describe('the size gate, told to count the phase', () => {
  it('answers exactly as it does when not told what to count', async () => {
    // Arrange
    const told = {phase: files(3), run: files(11)};

    // Act
    const stated = await judged(told, {since: 'phase', maxFiles: 10});
    const unstated = await judged(told, {maxFiles: 10});

    // Assert
    expect(stated).toEqual({
      pass: true,
      message:
        '3 file(s) changed, at most 10 allowed, and none of them sensitive.',
      evidence: {files: 3, limit: 10, sensitive: []},
    });
    expect(stated).toEqual(unstated);
  });
});

describe('the size gate, not told what to count', () => {
  it('counts the phase, as it always has', async () => {
    // Arrange
    const told = {phase: files(3), run: files(11)};

    // Act
    const outcome = await judged(told, {maxFiles: 10});

    // Assert
    expect(outcome.pass).toBe(true);
    expect(outcome.evidence).toEqual({files: 3, limit: 10, sensitive: []});
    expect(outcome.message).toBe(
      '3 file(s) changed, at most 10 allowed, and none of them sensitive.'
    );
  });
});
