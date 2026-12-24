import {LilCaddieError, NAME_PATTERN} from '@lilcaddie/shared';

import type {CustomGate, GateRegistry} from '../loop/gates.js';
import {
  gateLabel,
  importGate,
  unlistedImport,
  type GateFiles,
} from './gate_modules.js';

const GATE_EXTENSION = '.mjs';

function isGateFunction(value: unknown): value is CustomGate {
  return typeof value === 'function';
}

function notJudged(message: string): unknown {
  return {pass: false, evaluated: false, message};
}

function gateFromFile(files: GateFiles, file: string): CustomGate {
  return async (context, gate) => {
    try {
      const imported = await importGate(files, file);
      if (!imported.ok) return notJudged(imported.why);
      const {loaded} = imported;
      const implementation =
        typeof loaded === 'object' && loaded !== null && 'default' in loaded
          ? loaded.default
          : undefined;
      if (!isGateFunction(implementation)) {
        return {
          pass: false,
          message: `${gateLabel(file)} does not export a default function. Write: export default async (context, gate) => ({pass: true, message: "why"}).`,
        };
      }
      return await implementation(context, gate);
    } catch (error) {
      const unlisted = unlistedImport(error);
      if (unlisted === null) throw error;
      return notJudged(unlisted);
    }
  };
}

/** The gates that the files of a project's gates folder define, by name. None of them is run or imported here. */
export function loadCustomGates(files: GateFiles): GateRegistry {
  const gates = new Map<string, CustomGate>();
  const names = [...files.bytes.keys()]
    .filter(file => !file.includes('/') && file.endsWith(GATE_EXTENSION))
    .sort();
  for (const file of names) {
    const name = file.slice(0, -GATE_EXTENSION.length);
    if (!NAME_PATTERN.test(name)) {
      throw new LilCaddieError(
        `${gateLabel(file)}: "${name}" cannot be a gate name.`,
        {
          code: 'E_INVALID_DEFINITION',
          hint: 'Name the file in lower case with digits and hyphens, e.g. coverage-above.mjs. A loop refers to it by that name.',
        }
      );
    }
    gates.set(name, gateFromFile(files, file));
  }
  return Object.fromEntries(gates);
}
