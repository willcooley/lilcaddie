import {describe, expect, it} from 'vitest';

import type {SandboxContainerView, SandboxView} from '../api.js';
import {
  bytesWords,
  clearAsk,
  commandOf,
  freedWords,
  idleHelpers,
  memoryShare,
  sandboxSentence,
} from './sandbox_figures.js';

function container(
  name: string,
  kind: SandboxContainerView['kind'],
  running: boolean
): SandboxContainerView {
  return {
    name,
    kind,
    running,
    repository: null,
    startedAt: null,
    memoryBytes: running ? 50_000_000 : null,
    memoryLimitBytes: null,
    cpuPercent: null,
    diskBytes: 0,
  };
}

function view(
  containers: readonly SandboxContainerView[],
  diskBytes = 2_310_000_000,
  totalBytes: number | null = 8_000_000_000
): SandboxView {
  return {
    available: true,
    problem: null,
    now: '2026-12-05T00:00:00.000Z',
    containers: [...containers],
    memory: {
      usedBytes: containers.reduce(
        (sum, item) => sum + (item.memoryBytes ?? 0),
        0
      ),
      totalBytes,
      others: 0,
      othersBytes: 0,
    },
    held: [],
    diskBytes,
  };
}

describe('bytesWords', () => {
  it('uses the units Docker prints, with three figures', () => {
    expect(bytesWords(0)).toBe('0 B');
    expect(bytesWords(999)).toBe('999 B');
    expect(bytesWords(1_500)).toBe('1.50 kB');
    expect(bytesWords(38_260_000)).toBe('38.3 MB');
    expect(bytesWords(2_310_000_000)).toBe('2.31 GB');
    expect(bytesWords(null)).toBe('not known');
  });
});

describe('sandboxSentence', () => {
  it('says what is running, what it uses, and what is held', () => {
    expect(
      sandboxSentence(
        view([
          container('a', 'helper', true),
          container('b', 'run', true),
          container('c', 'run', false),
        ])
      )
    ).toBe(
      '2 containers are running, using 100 MB of memory, and 1 stopped one is left behind. The sandbox holds about 2.31 GB on disk.'
    );
  });

  it('says so when nothing is running, or nothing is here at all', () => {
    expect(sandboxSentence(view([container('c', 'run', false)], 0))).toBe(
      'No container is running, and 1 stopped one is left behind. The sandbox holds nothing on disk.'
    );
    expect(sandboxSentence(view([]))).toBe(
      'No container is here. The sandbox holds about 2.31 GB on disk.'
    );
  });
});

describe('memoryShare', () => {
  it('is the part of Docker’s memory the sandbox uses, when Docker said its total', () => {
    const one = [container('a', 'helper', true)];
    expect(memoryShare(view(one, 0, 200_000_000))).toBe(25);
    expect(memoryShare(view(one, 0, 10_000_000))).toBe(100);
    expect(memoryShare(view(one, 0, null))).toBeNull();
  });
});

describe('idleHelpers', () => {
  it('names only helpers that are running: runs are never stopped in bulk', () => {
    expect(
      idleHelpers([
        container('helper-on', 'helper', true),
        container('helper-off', 'helper', false),
        container('run-on', 'run', true),
        container('proxy-on', 'proxy', true),
      ])
    ).toEqual(['helper-on']);
  });
});

describe('clearAsk', () => {
  it('turns the dialog’s choices into the ask', () => {
    expect(clearAsk('168', 'both')).toEqual({
      action: 'clear',
      olderThanHours: 168,
      copies: true,
      buildCache: true,
    });
  });

  it('falls back to a day and nothing more for a choice it does not know', () => {
    expect(clearAsk('0', 'everything')).toEqual({
      action: 'clear',
      olderThanHours: 24,
      copies: false,
      buildCache: false,
    });
  });
});

describe('commandOf', () => {
  it('gives the command that does the same from a terminal', () => {
    expect(commandOf(clearAsk('1', 'copies'))).toBe(
      'lilcaddie sandbox clear --older-than 1 --copies --remove'
    );
    expect(commandOf({action: 'stop', names: ['a', 'b']})).toBe(
      'docker rm --force a b'
    );
  });
});

describe('freedWords', () => {
  it('adds up what the steps free, counting an unknown size as nothing', () => {
    expect(
      freedWords([{bytes: 1_000_000}, {bytes: null}, {bytes: 500_000}])
    ).toBe('1.50 MB');
  });
});
