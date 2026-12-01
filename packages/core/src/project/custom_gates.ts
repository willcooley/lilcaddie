import * as fs from 'node:fs';
import * as path from 'node:path';
import {pathToFileURL} from 'node:url';

import {
  LilCaddieError,
  NAME_PATTERN,
  isDirectory,
  sha256,
  walkFiles,
} from '@lilcaddie/shared';

import type {CustomGate, GateRegistry} from '../loop/gates.js';
import {PROJECT_DIR} from './locate.js';

export const GATES_DIR = 'gates';
const GATE_EXTENSION = '.mjs';

function isGateFunction(value: unknown): value is CustomGate {
  return typeof value === 'function';
}

function gateFromFile(file: string, label: string): CustomGate {
  return async (context, gate) => {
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

export function hashGateFiles(directory: string): Record<string, string> {
  const gatesDir = path.join(directory, GATES_DIR);
  if (!isDirectory(gatesDir)) return {};
  const hashes: Record<string, string> = {};
  for (const file of walkFiles(gatesDir)) {
    hashes[file] = sha256(fs.readFileSync(path.join(gatesDir, file)));
  }
  return hashes;
}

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
      throw new LilCaddieError(`${label}: "${name}" cannot be a gate name.`, {
        code: 'E_INVALID_DEFINITION',
        hint: 'Name the file in lower case with digits and hyphens, e.g. coverage-above.mjs. A loop refers to it by that name.',
      });
    }
    gates.set(name, gateFromFile(path.join(gatesDir, file), label));
  }
  return Object.fromEntries(gates);
}
