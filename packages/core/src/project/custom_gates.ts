/**
 * Custom gates from project files: `.looprig/gates/<name>.mjs`, each
 * exporting a default function `(context, gate) => ({pass, message})`.
 *
 * WHEN CODE RUNS: listing the files runs nothing. A gate's module is imported
 * only when that gate is judged, which is the same moment a `command` gate
 * would run a shell command from the same repository. Loading a project —
 * `status`, `loops`, `validate` — still executes nothing from it.
 *
 * FAILURE DIRECTION: closed. A module that cannot be imported throws, and
 * `evaluateGates` reports a throwing gate as failed; a module with no default
 * function is reported as failed here.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {pathToFileURL} from 'node:url';

import {
  LooprigError,
  NAME_PATTERN,
  isDirectory,
  sha256,
  walkFiles,
} from '@looprig/shared';

import type {CustomGate, GateRegistry} from '../loop/gates.js';
import {PROJECT_DIR} from './locate.js';

/** Where custom gates live, inside the project directory. */
export const GATES_DIR = 'gates';
const GATE_EXTENSION = '.mjs';

/** Narrowing only: what the function returns is parsed by the gate runner. */
function isGateFunction(value: unknown): value is CustomGate {
  return typeof value === 'function';
}

/** A gate whose implementation is imported from `file` when it is judged. */
function gateFromFile(file: string, label: string): CustomGate {
  return async (context, gate) => {
    // Node caches a module by URL for the life of the process, and the MCP
    // server lives across edits. Keying the URL on the content makes an
    // edited gate take effect on the next evaluation.
    const version = sha256(fs.readFileSync(file, 'utf8')).slice(0, 16);
    const loaded: unknown = await import(
      `${pathToFileURL(file).href}?v=${version}`
    );
    const implementation =
      typeof loaded === 'object' && loaded !== null && 'default' in loaded
        ? loaded.default
        : undefined;
    if (!isGateFunction(implementation)) {
      return {
        pass: false,
        message: `${label} does not export a default function. Write: export default async (context, gate) => ({pass: true, message: "why"}).`,
      };
    }
    return implementation(context, gate);
  };
}

/**
 * Hashes every file under the gates directory, by path: the gate modules and
 * anything they import from beside them. Reads the files; runs none.
 *
 * A run records the hash of this when it starts and refuses to continue if
 * it changes, so a gate cannot be edited mid-run to let the run pass.
 *
 * @param directory The project directory (`<root>/.looprig`).
 */
export function hashGateFiles(directory: string): Record<string, string> {
  const gatesDir = path.join(directory, GATES_DIR);
  if (!isDirectory(gatesDir)) return {};
  const hashes: Record<string, string> = {};
  for (const file of walkFiles(gatesDir)) {
    hashes[file] = sha256(fs.readFileSync(path.join(gatesDir, file)));
  }
  return hashes;
}

/**
 * Lists the custom gates a project defines, without running any of them.
 *
 * @param directory The project directory (`<root>/.looprig`).
 * @throws LooprigError `E_INVALID_DEFINITION` for a file whose name cannot be
 *     a gate name.
 */
export function loadCustomGates(directory: string): GateRegistry {
  const gatesDir = path.join(directory, GATES_DIR);
  if (!isDirectory(gatesDir)) return {};
  const gates = new Map<string, CustomGate>();
  const entries = fs
    .readdirSync(gatesDir, {withFileTypes: true})
    .filter(entry => entry.isFile() && entry.name.endsWith(GATE_EXTENSION))
    .map(entry => entry.name)
    .sort();
  for (const file of entries) {
    const label = `${PROJECT_DIR}/${GATES_DIR}/${file}`;
    const name = file.slice(0, -GATE_EXTENSION.length);
    if (!NAME_PATTERN.test(name)) {
      throw new LooprigError(`${label}: "${name}" cannot be a gate name.`, {
        code: 'E_INVALID_DEFINITION',
        hint: 'Name the file in lower case with digits and hyphens, e.g. coverage-above.mjs. A loop refers to it by that name.',
      });
    }
    gates.set(name, gateFromFile(path.join(gatesDir, file), label));
  }
  return Object.fromEntries(gates);
}
