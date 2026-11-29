/**
 * The corpus of false blocks: correct work that a shared flow gate must
 * pass. See `../fixtures/false-blocks/README.md` for what a case is and when
 * one is added. This file only runs them; it holds no cases of its own.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {z} from 'zod';

import {execCommand} from '@looprig/core';
import {allowLongTests, writeFixture} from '@looprig/testing';

// The gates are run against each case, and some run shell commands.
allowLongTests();

const CORPUS = fileURLToPath(
  new URL('../fixtures/false-blocks/', import.meta.url)
);
const GATES = fileURLToPath(new URL('../flows/shared/gates/', import.meta.url));

const caseSchema = z.strictObject({
  gate: z.string().regex(/^[a-z][a-z0-9-]*$/),
  why: z.string().min(20),
  seen: z.string().min(1),
  options: z.record(z.string(), z.unknown()),
  outputs: z.record(z.string(), z.unknown()).default({}),
  files: z.record(z.string(), z.string()),
});

const outcomeSchema = z.object({pass: z.boolean(), message: z.string()});

const caseFiles = fs
  .readdirSync(CORPUS)
  .filter(name => name.endsWith('.json'))
  .sort();

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'looprig-false-blocks-'));
});

afterEach(() => {
  fs.rmSync(root, {recursive: true, force: true});
});

describe('correct work the shared gates must not block', () => {
  it('has cases to run, each named for the gate it is about', () => {
    expect(caseFiles.length).toBeGreaterThan(0);
    for (const file of caseFiles) {
      const parsed = caseSchema.parse(
        JSON.parse(fs.readFileSync(path.join(CORPUS, file), 'utf8'))
      );
      expect(file.startsWith(`${parsed.gate}--`), file).toBe(true);
      expect(fs.existsSync(path.join(GATES, `${parsed.gate}.mjs`)), file).toBe(
        true
      );
    }
  });

  it.each(caseFiles)('%s', async file => {
    const fixture = caseSchema.parse(
      JSON.parse(fs.readFileSync(path.join(CORPUS, file), 'utf8'))
    );
    for (const [relative, content] of Object.entries(fixture.files)) {
      writeFixture(root, relative, content);
    }
    const loaded: unknown = await import(
      pathToFileURL(path.join(GATES, `${fixture.gate}.mjs`)).href
    );
    const gate =
      typeof loaded === 'object' && loaded !== null && 'default' in loaded
        ? loaded.default
        : undefined;
    if (typeof gate !== 'function') {
      throw new Error(`${fixture.gate}.mjs has no default export to run.`);
    }
    // What the engine gives a gate, with nothing recorded but the outputs
    // the case names: these gates read the repository and the outputs only.
    const context = {
      root,
      phase: {id: 'case', outputs: {}},
      exec: (command: string) => execCommand(root, command),
      evidence: () => [],
      outputs: () => fixture.outputs,
      approvals: () => [],
      approvalProblems: () => [],
      artifact: () => null,
      phaseSnapshot: () => ({}),
      fingerprint: () => null,
      changes: () => null,
      memories: () => [],
    };
    const returned: unknown = await (
      gate as (context: unknown, gate: unknown) => unknown
    )(context, {
      type: 'custom',
      name: fixture.gate,
      id: fixture.gate,
      options: fixture.options,
    });
    const outcome = outcomeSchema.parse(returned);
    // On failure, say what the gate said and why the work was in fact right.
    expect(
      outcome.pass,
      `${fixture.gate} blocked correct work.\nIt said: ${outcome.message}\nThe work was right because: ${fixture.why}`
    ).toBe(true);
  });
});
