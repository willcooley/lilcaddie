import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ENV, isLilCaddieError} from '@lilcaddie/shared';
import {clearLilCaddieEnv, standInSandbox} from '@lilcaddie/testing';

import {Engine} from '../engine/engine.js';
import {parseLoop, type Loop} from '../loop/definition.js';
import {queryEvents, verifyChain} from '../store/ledger.js';
import {openStore, type Store} from '../store/store.js';
import {
  MAX_RESERVATIONS,
  MAX_RESERVED_GLOBS,
  reservedByOther,
} from './reservations.js';

let root: string;
let store: Store;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'lilcaddie-reserve-'));
  store = openStore(path.join(root, '.lilcaddie', 'state', 'lilcaddie.db'));
  clearLilCaddieEnv();
  vi.stubEnv(ENV.now, '2026-01-01T00:00:00.000Z');
});

afterEach(() => {
  vi.unstubAllEnvs();
  store.close();
  fs.rmSync(root, {recursive: true, force: true});
});

function engineAs(actor: string): Engine {
  const loop = parseLoop({name: 'work', phases: [{id: 'do'}]}, 'test');
  return new Engine({
    store,
    root,
    loops: new Map<string, Loop>([[loop.name, loop]]),
    actor,
  });
}

function refusal(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
}

const at = (time: string): void => {
  vi.stubEnv(ENV.now, `2026-01-01T${time}.000Z`);
};

const kinds = (): string[] =>
  queryEvents(store.db, {kind: 'files.*', limit: 200}).events.map(
    event => event.kind
  );

describe('a file reservation', () => {
  it('keeps another agent from a file it covers, and not its holder', () => {
    const claude = engineAs('mcp:claude-code');

    const held = claude.reserveFiles({
      globs: ['./src/billing/**', 'README.md'],
      note: 'Reworking invoices',
    });

    expect(held).toMatchObject([
      {
        glob: 'src/billing/**',
        agent: 'claude',
        note: 'Reworking invoices',
        reservedAt: '2026-01-01T00:00:00.000Z',
        expires: '2026-01-01T01:00:00.000Z',
      },
      {glob: 'README.md', agent: 'claude'},
    ]);
    expect(
      claude.reservedByOther('src/billing/invoice.ts', 'codex')
    ).toMatchObject({glob: 'src/billing/**', agent: 'claude'});
    expect(
      claude.reservedByOther('src\\billing\\tax\\vat.ts', 'codex')
    ).not.toBeNull();
    expect(claude.reservedByOther('README.md', 'codex')).not.toBeNull();
    expect(claude.reservedByOther('src/billing/invoice.ts', 'claude')).toBe(
      null
    );
    expect(claude.reservedByOther('src/shop/cart.ts', 'codex')).toBeNull();
    expect(kinds()).toEqual(['files.reserved']);
    expect(verifyChain(store.db).ok).toBe(true);
  });

  it('runs out by itself, and is kept by reserving again', () => {
    const claude = engineAs('mcp:claude-code');
    claude.reserveFiles({globs: ['src/**'], minutes: 30});

    at('00:29:00');
    expect(claude.reservedByOther('src/a.ts', 'codex')).not.toBeNull();
    const [kept] = claude.reserveFiles({globs: ['src/**'], minutes: 30});
    expect(kept).toMatchObject({
      reservedAt: '2026-01-01T00:00:00.000Z',
      expires: '2026-01-01T00:59:00.000Z',
    });

    at('00:59:00');
    expect(claude.reservedByOther('src/a.ts', 'codex')).toBeNull();
    expect(claude.fileReservations()).toEqual([]);
    engineAs('mcp:codex-cli').reserveFiles({globs: ['src/**']});
    expect(kinds()).toEqual([
      'files.reserved',
      'files.reserved',
      'files.released',
      'files.reserved',
    ]);
  });

  it('refuses a glob another agent holds, and reserves nothing of that call', () => {
    engineAs('mcp:claude-code').reserveFiles({globs: ['src/**']});
    const codex = engineAs('mcp:codex-cli');

    const error = refusal(() =>
      codex.reserveFiles({globs: ['docs/**', 'src/**']})
    );

    expect(isLilCaddieError(error, 'E_LEASED')).toBe(true);
    expect(String(error)).toContain('reserved by claude');
    expect(codex.fileReservations().map(held => held.glob)).toEqual(['src/**']);
  });

  it('refuses a glob that overlaps another agent’s, however the two are written', () => {
    const claude = engineAs('mcp:claude-code');
    const codex = engineAs('mcp:codex-cli');
    claude.reserveFiles({globs: ['src/**', 'docs/guide.md']});

    for (const overlapping of [
      ['src/shop/**'],
      ['src/shop/cart.ts'],
      ['**/*.md'],
      ['lib/**', 'src/*.ts'],
    ]) {
      const error = refusal(() => codex.reserveFiles({globs: overlapping}));
      expect(isLilCaddieError(error, 'E_LEASED'), overlapping.join()).toBe(
        true
      );
      expect(String(error)).toContain('reserved by claude');
    }
    expect(codex.reserveFiles({globs: ['lib/**', 'docs/*.txt']})).toHaveLength(
      2
    );
    expect(claude.reserveFiles({globs: ['src/shop/**']})).toHaveLength(1);
    expect(codex.reservedByOther('src/shop/cart.ts', 'codex')).toMatchObject({
      agent: 'claude',
    });

    claude.releaseFiles();
    expect(codex.reserveFiles({globs: ['src/shop/**']})).toHaveLength(1);
  });

  it('is ended by its holder, wholly or glob by glob, and never by another agent', () => {
    const claude = engineAs('mcp:claude-code');
    const codex = engineAs('mcp:codex-cli');
    claude.reserveFiles({globs: ['src/**', 'docs/**']});

    expect(codex.releaseFiles({of: 'claude'})).toEqual([]);
    expect(codex.releaseFiles({globs: ['src/**']})).toEqual([]);
    expect(claude.fileReservations()).toHaveLength(2);

    expect(
      claude.releaseFiles({globs: ['./docs/**']}).map(held => held.glob)
    ).toEqual(['docs/**']);
    expect(claude.releaseFiles().map(held => held.glob)).toEqual(['src/**']);
    expect(claude.releaseFiles()).toEqual([]);
    expect(kinds()).toEqual([
      'files.reserved',
      'files.released',
      'files.released',
    ]);
  });

  it('is ended by a person, whoever holds it, and a person holds theirs as "human"', () => {
    engineAs('mcp:claude-code').reserveFiles({globs: ['src/**']});
    engineAs('mcp:codex-cli').reserveFiles({globs: ['docs/**']});
    const person = engineAs('cli:chris');

    expect(person.reserveFiles({globs: ['infra/**']})[0]?.agent).toBe('human');
    expect(
      person.releaseFiles({of: 'claude', note: 'That session is over.'})
    ).toMatchObject([{glob: 'src/**', agent: 'claude'}]);
    expect(person.releaseFiles().map(held => held.agent)).toEqual([
      'codex',
      'human',
    ]);
  });

  it('refuses what is not a glob inside the repository, and too many or too long', () => {
    const claude = engineAs('mcp:claude-code');
    for (const globs of [
      [],
      [''],
      ['/etc/passwd'],
      ['C:/Windows/**'],
      ['../other/**'],
      ['src/../../other'],
      ['src\\..\\..\\other'],
      Array.from({length: MAX_RESERVED_GLOBS + 1}, (_, index) => `f${index}`),
    ]) {
      expect(
        isLilCaddieError(
          refusal(() => claude.reserveFiles({globs})),
          'E_INVALID_INPUT'
        ),
        JSON.stringify(globs).slice(0, 60)
      ).toBe(true);
    }
    for (const minutes of [0, 1.5, 24 * 60 + 1]) {
      expect(
        isLilCaddieError(
          refusal(() => claude.reserveFiles({globs: ['src/**'], minutes})),
          'E_INVALID_INPUT'
        )
      ).toBe(true);
    }
    expect(kinds()).toEqual([]);
  });

  it('holds two hundred at most', () => {
    const claude = engineAs('mcp:claude-code');
    for (let start = 0; start < MAX_RESERVATIONS; start += MAX_RESERVED_GLOBS) {
      claude.reserveFiles({
        globs: Array.from(
          {length: Math.min(MAX_RESERVED_GLOBS, MAX_RESERVATIONS - start)},
          (_, index) => `f${start + index}.ts`
        ),
      });
    }
    expect(claude.fileReservations()).toHaveLength(MAX_RESERVATIONS);

    const error = refusal(() => claude.reserveFiles({globs: ['one-more.ts']}));

    expect(isLilCaddieError(error, 'E_LEASED')).toBe(true);
    expect(claude.reserveFiles({globs: ['f0.ts']})).toHaveLength(1);
  });
});

describe('a reservation of a file whose name differs in letter case', () => {
  const REAL_PLATFORM = process.platform;

  const runsOn = (platform: NodeJS.Platform): void => {
    Object.defineProperty(process, 'platform', {value: platform});
  };

  afterEach(() => {
    runsOn(REAL_PLATFORM);
  });

  it.each([
    ['on Windows', 'win32', false],
    ['on macOS', 'darwin', false],
    ['in the sandbox, whose files may lie on such a disk', 'linux', true],
  ] as const)(
    'is refused %s, and nothing of that call is reserved',
    (_, platform, sandboxed) => {
      // Arrange
      runsOn(platform);
      if (sandboxed) standInSandbox();
      engineAs('mcp:claude-code').reserveFiles({globs: ['src/Billing.ts']});
      const codex = engineAs('mcp:codex');

      // Act
      const refused = refusal(() =>
        codex.reserveFiles({globs: ['docs/new.md', 'SRC/billing.ts']})
      );

      // Assert
      expect(isLilCaddieError(refused, 'E_LEASED')).toBe(true);
      expect(kinds()).toEqual(['files.reserved']);
    }
  );

  it('is made on Linux, where they are two files', () => {
    // Arrange
    runsOn('linux');
    engineAs('mcp:claude-code').reserveFiles({globs: ['src/Billing.ts']});
    const codex = engineAs('mcp:codex');

    // Act
    const held = codex.reserveFiles({globs: ['SRC/billing.ts']});

    // Assert
    expect(held).toMatchObject([{glob: 'SRC/billing.ts', agent: 'codex'}]);
  });

  it.each([
    ['on macOS', 'darwin', 'claude'],
    ['on Linux', 'linux', undefined],
  ] as const)(
    'covers the file %s only where the two may be one: %s, %s',
    (_, platform, holder) => {
      // Arrange
      runsOn(platform);
      engineAs('mcp:claude-code').reserveFiles({globs: ['src/Billing.ts']});

      // Act
      const held = reservedByOther(store.db, 'SRC/billing.ts', 'codex');

      // Assert
      expect(held?.agent).toBe(holder);
    }
  );
});
