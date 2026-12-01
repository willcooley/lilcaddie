import {describe, expect, it} from 'vitest';

import {EXIT_ERROR, EXIT_OK} from './cli.js';
import {sayWaiting} from './commands/sandbox.js';

function listener(): {readonly said: string[]; err(text: string): void} {
  const said: string[] = [];
  return {said, err: text => said.push(text)};
}

const answer = (run: unknown, decisions: readonly unknown[] = []): string =>
  JSON.stringify({run, pendingDecisions: decisions});

const STOPPED = {
  id: 'r_1',
  loop: 'careful',
  status: 'escalated',
  reason: 'This phase needs human approval.',
};

describe('what a sandbox run says, when it ends, of what waits in the sandbox', () => {
  it('names the run that stopped, where its record is, and how to answer it', async () => {
    const io = listener();
    await sayWaiting(io, () =>
      Promise.resolve({code: EXIT_OK, out: answer(STOPPED)})
    );
    expect(io.said).toHaveLength(3);
    expect(io.said[0]).toBe(
      'lilcaddie: in the sandbox, run r_1 (careful) has stopped and waits for you: This phase needs human approval.'
    );
    expect(io.said[1]).toMatch(/`lilcaddie status` here does not show it/);
    expect(io.said[2]).toMatch(
      /lilcaddie sandbox on, then lilcaddie status and lilcaddie approve/
    );
    expect(io.said[2]).toMatch(/kept, not written over/);
  });

  it('gives each thing that waits a line, each ended as a sentence', async () => {
    const io = listener();
    await sayWaiting(io, () =>
      Promise.resolve({
        code: EXIT_OK,
        out: answer({...STOPPED, status: 'paused'}, [{id: 'd_1'}]),
      })
    );
    expect(io.said.slice(0, 2)).toEqual([
      'lilcaddie: in the sandbox, run r_1 (careful) is paused.',
      "lilcaddie: in the sandbox, 1 decision(s) of the agent's wait for your approval.",
    ]);
    expect(io.said).toHaveLength(4);
  });

  it('says nothing where nothing waits, or where there is no record', async () => {
    for (const out of [
      answer(null),
      answer({...STOPPED, status: 'completed'}),
      '',
    ]) {
      const io = listener();
      await sayWaiting(io, () => Promise.resolve({code: EXIT_OK, out}));
      expect(io.said).toEqual([]);
    }
  });

  it('says nothing, and does not fail, where the record could not be asked', async () => {
    const failed = listener();
    await sayWaiting(failed, () =>
      Promise.resolve({code: EXIT_ERROR, out: answer(STOPPED)})
    );
    expect(failed.said).toEqual([]);

    const missing = listener();
    await expect(
      sayWaiting(missing, () =>
        Promise.reject(new Error('docker is not running'))
      )
    ).resolves.toBeUndefined();
    expect(missing.said).toEqual([]);
  });
});
