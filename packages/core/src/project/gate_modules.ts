import * as nodeModule from 'node:module';
import * as path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {z} from 'zod';

import {canonicalJson, oneLine, sha256, toPosix} from '@lilcaddie/shared';

import {PROJECT_DIR} from './locate.js';

export const GATES_DIR = 'gates';

/** The query of a gate's address: it says which reading of the folder the file is of. */
const VERSION_QUERY = 'lilcaddie-gates';

const MODULE_FORMATS: Readonly<Record<string, 'module' | 'json'>> = {
  '.mjs': 'module',
  '.js': 'module',
  '.json': 'json',
};

/** The files of a project's gates folder as they were read, by their paths in it. */
export interface GateFiles {
  /** The absolute path of the folder. */
  readonly directory: string;
  readonly bytes: ReadonlyMap<string, Buffer>;
}

export function gateHashes({bytes}: GateFiles): Record<string, string> {
  return Object.fromEntries(
    [...bytes].map(([file, content]) => [file, sha256(content)])
  );
}

export function gateLabel(file: string): string {
  return `${PROJECT_DIR}/${GATES_DIR}/${file}`;
}

interface ServedGates extends GateFiles {
  /** The addresses whose content came from `bytes`. */
  readonly served: Set<string>;
}

/** Every reading of a gates folder a gate was run from, by folder and version. It is kept for as long as Node keeps the modules: a gate may import a file late. */
const readings = new Map<string, Map<string, ServedGates>>();
let hooked = false;

/** The condition Node resolves under for `require`, that of `createRequire` included, and never for an import. */
const REQUIRE_CONDITION = 'require';

/** An import of a gate that a person was not asked about. */
class UnlistedImport extends Error {}

interface GateAddress {
  readonly directory: string;
  readonly file: string;
  /** Null where the address says nothing of the reading. */
  readonly gates: ServedGates | null;
}

/** What a gate's address stands for, or null where the file is in no folder of gates that was read. */
function gateAt(address: string | undefined): GateAddress | null {
  if (address?.startsWith('file:') !== true || !URL.canParse(address)) {
    return null;
  }
  const url = new URL(address);
  let absolute: string;
  try {
    absolute = fileURLToPath(url);
  } catch {
    // An address that names no file of this machine is no gate's.
    return null;
  }
  for (const [directory, versions] of readings) {
    const relative = path.relative(directory, absolute);
    if (
      relative === '' ||
      path.isAbsolute(relative) ||
      relative.split(path.sep)[0] === '..'
    ) {
      continue;
    }
    const version = url.searchParams.get(VERSION_QUERY);
    return {
      directory,
      file: toPosix(relative),
      gates: version === null ? null : (versions.get(version) ?? null),
    };
  }
  return null;
}

function formatOf(file: string): 'module' | 'json' | null {
  return MODULE_FORMATS[path.extname(file)] ?? null;
}

/** The address of the file a gate imports, or null where that is not one of those a person agrees to. */
function addressOfImport(specifier: string, from: string): string | null {
  const parent = gateAt(from);
  const namesFile = /^(?:\.{0,2}\/|file:)/.test(specifier);
  if (parent?.gates == null || !namesFile || !URL.canParse(specifier, from)) {
    return null;
  }
  const url = new URL(specifier, from);
  const version = new URL(from).searchParams.get(VERSION_QUERY);
  if (version !== null) url.searchParams.set(VERSION_QUERY, version);
  const target = gateAt(url.href);
  return target?.gates === parent.gates &&
    parent.gates.bytes.has(target.file) &&
    formatOf(target.file) !== null
    ? url.href
    : null;
}

function hookImports(): void {
  if (hooked) return;
  nodeModule.registerHooks({
    resolve(specifier, context, next) {
      const own = gateAt(specifier);
      if (own?.gates?.bytes.has(own.file) === true) {
        return {
          url: specifier,
          format: formatOf(own.file),
          shortCircuit: true,
        };
      }
      const from = context.parentURL;
      const parent = gateAt(from);
      if (
        from === undefined ||
        parent === null ||
        nodeModule.isBuiltin(specifier)
      ) {
        return next(specifier, context);
      }
      // Some versions of Node give the reading in the address of a parent that requires, and some leave it out.
      const url = context.conditions.includes(REQUIRE_CONDITION)
        ? null
        : addressOfImport(specifier, from);
      if (url === null) {
        throw new UnlistedImport(
          `${gateLabel(parent.file)} imports ${oneLine(specifier)}, which is not among the files under ${PROJECT_DIR}/${GATES_DIR}/ that a person agrees to. Copy it there, or run it as a command with context.exec.`
        );
      }
      return {url, shortCircuit: true};
    },
    load(url, context, next) {
      const asked = gateAt(url);
      const source = asked?.gates?.bytes.get(asked.file);
      const format = asked === null ? null : formatOf(asked.file);
      if (asked?.gates == null || source === undefined || format === null) {
        return next(url, context);
      }
      asked.gates.served.add(url);
      return {format, source, shortCircuit: true};
    },
  });
  hooked = true;
}

// Imported from a module that Node itself loads: a tool that rewrites the imports of this file, as Vitest does, would
// read the gate from the disk.
const IMPORTER =
  'data:text/javascript,export default (address) => import(address)';

type Importer = (address: string) => Promise<unknown>;

function isImporter(value: unknown): value is Importer {
  return typeof value === 'function';
}

const importerSchema = z.object({default: z.custom<Importer>(isImporter)});
let importer: Importer | undefined;

async function importAddress(address: string): Promise<unknown> {
  if (importer === undefined) {
    const {default: loaded} = importerSchema.parse(await import(IMPORTER));
    importer = loaded;
  }
  return importer(address);
}

export type GateImport =
  | {readonly ok: true; readonly loaded: unknown}
  | {readonly ok: false; readonly why: string};

/**
 * What went wrong in a gate because it imports what no person agreed to, in
 * words for whoever reads its judging, or null where that was not it.
 */
export function unlistedImport(error: unknown): string | null {
  return error instanceof UnlistedImport ? error.message : null;
}

/** Imports a gate and all it imports from what was read of its folder, and never from the disk. */
export async function importGate(
  files: GateFiles,
  file: string
): Promise<GateImport> {
  // An older Node has no such function, whatever its types say.
  if (typeof nodeModule.registerHooks !== 'function') {
    return {
      ok: false,
      why: `${gateLabel(file)} was not run: Node ${process.versions.node} cannot run a gate as it was agreed to. Use Node 22.18 or newer.`,
    };
  }
  const version = sha256(canonicalJson(gateHashes(files)));
  const versions =
    readings.get(files.directory) ?? new Map<string, ServedGates>();
  readings.set(files.directory, versions);
  const gates = versions.get(version) ?? {...files, served: new Set<string>()};
  versions.set(version, gates);
  hookImports();
  const url = pathToFileURL(path.join(files.directory, file));
  url.searchParams.set(VERSION_QUERY, version);
  const loaded = await importAddress(url.href);
  return gates.served.has(url.href)
    ? {ok: true, loaded}
    : {
        ok: false,
        why: `${gateLabel(file)} was not run as it was agreed to: something else in this process loads modules first. Run lilcaddie on its own.`,
      };
}
