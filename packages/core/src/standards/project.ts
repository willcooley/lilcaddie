import * as fs from 'node:fs';
import * as path from 'node:path';
import {z} from 'zod';

import {
  PROJECT_DIR,
  canonicalJson,
  errorChain,
  isInside,
  sha256,
  stripBom,
} from '@lilcaddie/shared';

import {
  bindingSchema,
  profileSchema,
  projectPackSchema,
  type Binding,
  type Profile,
  type ProjectPack,
} from './schema.js';

/** Where a project keeps its rule-pack files, relative to its root. */
export const STANDARDS_DIR = `${PROJECT_DIR}/standards`;
export const PROFILE_FILE = `${STANDARDS_DIR}/profile.json`;
export const BINDINGS_DIR = `${STANDARDS_DIR}/bindings`;
export const PACKS_DIR = `${STANDARDS_DIR}/packs`;
export const CATALOGUES_DIR = `${STANDARDS_DIR}/catalogues`;

/** The most files of one kind read from the folder, and the largest. */
const MAX_FILES = 50;
const MAX_FILE_BYTES = 1024 * 1024;

/** A file of the project's, read: its content parsed, or why it could not be. */
export type ReadDocument<T> =
  | {
      readonly ok: true;
      readonly path: string;
      readonly hash: string;
      readonly body: string;
      readonly value: T;
    }
  | {readonly ok: false; readonly path: string; readonly problem: string};

function readDocument<S extends z.ZodType>(
  root: string,
  relative: string,
  schema: S
): ReadDocument<z.output<S>> {
  const absolute = path.join(root, relative);
  let raw: string;
  try {
    if (fs.statSync(absolute).size > MAX_FILE_BYTES) {
      return {
        ok: false,
        path: relative,
        problem: `${relative} is larger than ${MAX_FILE_BYTES} bytes.`,
      };
    }
    raw = fs.readFileSync(absolute, 'utf8');
  } catch (error) {
    return {
      ok: false,
      path: relative,
      problem: `${relative} could not be read: ${errorChain(error)}`,
    };
  }
  let data: unknown;
  try {
    data = JSON.parse(stripBom(raw)) as unknown;
  } catch (error) {
    return {
      ok: false,
      path: relative,
      problem: `${relative} is not JSON: ${errorChain(error)}`,
    };
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    return {
      ok: false,
      path: relative,
      problem: `${relative} is not valid:\n${z.prettifyError(parsed.error)}`,
    };
  }
  return {
    ok: true,
    path: relative,
    hash: sha256(raw),
    body: raw,
    value: parsed.data,
  };
}

function jsonFilesIn(root: string, folder: string): readonly string[] {
  try {
    return fs
      .readdirSync(path.join(root, folder), {withFileTypes: true})
      .filter(entry => entry.isFile() && entry.name.endsWith('.json'))
      .map(entry => `${folder}/${entry.name}`)
      .sort()
      .slice(0, MAX_FILES);
  } catch {
    // No such folder: the project has none of these.
    return [];
  }
}

/** The project's profile: absent, read, or unreadable. */
export type ReadProfile =
  | {readonly found: false}
  | {readonly found: true; readonly document: ReadDocument<Profile>};

export function readProfile(root: string): ReadProfile {
  if (!fs.existsSync(path.join(root, PROFILE_FILE))) return {found: false};
  return {
    found: true,
    document: readDocument(root, PROFILE_FILE, profileSchema),
  };
}

/**
 * A binding as a person approves it: its own text and, where it names an adapter, the text of every file the adapter
 * runs. The hash covers both, so an adapter changed after the approval makes the binding unapproved again.
 */
function withAdapterFiles(
  root: string,
  document: ReadDocument<Binding>
): ReadDocument<Binding> {
  if (!document.ok || document.value.adapter === undefined) return document;
  const files: Record<string, string> = {};
  for (const file of document.value.adapter.files) {
    const absolute = path.resolve(root, file);
    if (!isInside(root, absolute)) {
      return {
        ok: false,
        path: document.path,
        problem: `${document.path}: the adapter file ${file} is not inside the repository.`,
      };
    }
    try {
      if (fs.statSync(absolute).size > MAX_FILE_BYTES) {
        return {
          ok: false,
          path: document.path,
          problem: `${document.path}: the adapter file ${file} is larger than ${MAX_FILE_BYTES} bytes.`,
        };
      }
      files[file.replace(/\\/g, '/')] = fs.readFileSync(absolute, 'utf8');
    } catch (error) {
      return {
        ok: false,
        path: document.path,
        problem: `${document.path}: the adapter file ${file} could not be read: ${errorChain(error)}. Write it, or name the files the adapter command runs under adapter.files.`,
      };
    }
  }
  const body = canonicalJson({binding: document.body, adapter: files});
  return {...document, body, hash: sha256(body)};
}

export function readBindings(
  root: string
): ReadonlyArray<ReadDocument<Binding>> {
  return jsonFilesIn(root, BINDINGS_DIR).map(file =>
    withAdapterFiles(root, readDocument(root, file, bindingSchema))
  );
}

export function readProjectPacks(
  root: string
): ReadonlyArray<ReadDocument<ProjectPack>> {
  return jsonFilesIn(root, PACKS_DIR).map(file =>
    readDocument(root, file, projectPackSchema)
  );
}

/** One file of the project's standards folder, by its path relative to the root, if it is its profile, a binding or a pack. */
export function readStandardsDocument(
  root: string,
  relative: string
):
  | {readonly kind: 'binding'; readonly document: ReadDocument<Binding>}
  | {readonly kind: 'pack'; readonly document: ReadDocument<ProjectPack>}
  | {readonly kind: 'profile'; readonly document: ReadDocument<Profile>}
  | null {
  const posix = relative.replace(/\\/g, '/').replace(/^\.\//, '');
  if (posix === PROFILE_FILE) {
    return {
      kind: 'profile',
      document: readDocument(root, posix, profileSchema),
    };
  }
  if (path.posix.dirname(posix) === BINDINGS_DIR && posix.endsWith('.json')) {
    return {
      kind: 'binding',
      document: withAdapterFiles(
        root,
        readDocument(root, posix, bindingSchema)
      ),
    };
  }
  if (path.posix.dirname(posix) === PACKS_DIR && posix.endsWith('.json')) {
    return {
      kind: 'pack',
      document: readDocument(root, posix, projectPackSchema),
    };
  }
  return null;
}
