import {readFileSync} from 'node:fs';

import {parse} from 'smol-toml';
import {describe, expect, it} from 'vitest';
import {z} from 'zod';

/**
 * `mise.toml` and `package.json`, at the repository's root, each say which
 * pnpm and which Node this repository is built with. These tests hold the
 * two files to each other, so that `mise run setup` installs what the rest
 * of the repository expects.
 */

const miseSchema = z.object({
  tools: z.object({node: z.string(), pnpm: z.string()}),
  tasks: z.object({
    setup: z.object({run: z.array(z.string())}),
    update: z.object({run: z.array(z.string())}),
    verify: z.object({run: z.string()}),
  }),
});

const packageSchema = z.object({
  packageManager: z.string(),
  engines: z.object({node: z.string()}),
});

function readRoot(name: string): string {
  return readFileSync(new URL(`../../../${name}`, import.meta.url), 'utf8');
}

const mise = miseSchema.parse(parse(readRoot('mise.toml')));
const root = packageSchema.parse(JSON.parse(readRoot('package.json')));

describe('mise.toml', () => {
  it('installs the pnpm that package.json names', () => {
    expect(`pnpm@${mise.tools.pnpm}`).toBe(root.packageManager);
  });

  it('installs a Node major that package.json accepts', () => {
    const wanted = /^>=(\d+)\./.exec(root.engines.node);
    expect(wanted, 'engines.node is expected to read ">=major.minor"').not.toBe(
      null
    );
    expect(Number(mise.tools.node)).toBeGreaterThanOrEqual(Number(wanted?.[1]));
  });

  it('sets a clone up from the lockfile, then builds it', () => {
    expect(mise.tasks.setup.run.slice(0, 2)).toEqual([
      'pnpm install --frozen-lockfile',
      'pnpm build',
    ]);
  });

  it('updates a clone by pulling, then doing what setup does', () => {
    expect(mise.tasks.update.run.slice(0, 3)).toEqual([
      'git pull --ff-only',
      ...mise.tasks.setup.run.slice(0, 2),
    ]);
  });

  it('runs the same verify as everyone else', () => {
    expect(mise.tasks.verify.run).toBe('pnpm verify');
  });
});
