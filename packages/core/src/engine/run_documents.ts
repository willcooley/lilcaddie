import * as fs from 'node:fs';
import * as path from 'node:path';

import {NAME_PATTERN, isInside, truncate, type RunId} from '@lilcaddie/shared';

import {queryEvents} from '../store/ledger.js';
import {getRun, outputsFor, type EngineContext} from './context.js';

/** How many documents of a run are shown or sent, the first of them. */
export const MAX_DOCUMENTS = 80;
export const MAX_DOCUMENT_BYTES = 512 * 1024;
/** The longest name of a document that is shown or sent. `runDocuments` gives longer ones, to be told as left out. */
export const MAX_DOCUMENT_NAME_CHARS = 400;
const MAX_FOLDER_DEPTH = 3;
const MAX_FOLDER_ENTRIES = 500;
const MAX_RENDER_EVENTS = 500;
const MAX_ARTIFACT_CHARS = 120;

const TEXT = /\.(md|markdown|txt|json|ya?ml|csv|log|diff|patch)$/i;

export interface RunDocument {
  /** Its path from the repository's root, with forward slashes. */
  readonly file: string;
  /** Whether the run rendered it as an artifact, or it was found in the run's own folder. */
  readonly source: 'rendered' | 'folder';
  readonly artifact: string | null;
  /** Null where no file of the repository is there now. */
  readonly bytes: number | null;
  readonly changedAt: string | null;
}

export interface RunDocuments {
  /** The run's own folders of documents. */
  readonly folders: readonly string[];
  readonly documents: readonly RunDocument[];
}

/** What reading a document gave: its bytes, or why there are none. */
export type DocumentRead =
  | {readonly state: 'read'; readonly bytes: Buffer}
  | {readonly state: 'gone'; readonly cause?: unknown}
  | {readonly state: 'too-large'};

/** Whether a file's name says that it holds text. */
export const isNamedAsText = (file: string): boolean => TEXT.test(file);

/** A recorded name as a path inside the repository; null where it is absolute or climbs out of it. */
function recordedFile(file: string): string | null {
  const written = file.trim().replaceAll('\\', '/');
  if (written === '' || written.startsWith('/') || /^[a-z]:/i.test(written)) {
    return null;
  }
  const clean = path.posix.normalize(written).replace(/\/$/, '');
  return clean.split('/').includes('..') ? null : clean;
}

/** The file as it is on disk now; null where there is none, or none inside the repository. */
function locate(
  root: string,
  file: string
): {readonly bytes: number; readonly changedAt: string} | null {
  const absolute = path.resolve(root, file);
  if (!isInside(root, absolute)) return null;
  try {
    const found = fs.statSync(absolute);
    return found.isFile()
      ? {
          bytes: found.size,
          changedAt: new Date(found.mtimeMs).toISOString(),
        }
      : null;
  } catch {
    // Deleted, moved or not to be looked at: none that can be read is there.
    return null;
  }
}

function runFolders(ctx: EngineContext, runId: RunId): string[] {
  const named = outputsFor(ctx, runId)['slug'];
  if (typeof named !== 'string' || !NAME_PATTERN.test(named)) return [];
  const loop = ctx.loops.get(getRun(ctx, runId).loop);
  if (loop === undefined) return [];
  const areas = new Set<string>();
  for (const phase of loop.phases) {
    for (const gate of phase.gates) {
      if (gate.type !== 'custom') continue;
      const area = gate.options['area'];
      if (typeof area === 'string' && NAME_PATTERN.test(area)) areas.add(area);
    }
  }
  return [...areas].sort().map(area => `docs/${area}/${named}`);
}

function filesUnder(root: string, folder: string): string[] {
  const start = path.resolve(root, folder);
  if (!isInside(root, start)) return [];
  const files: string[] = [];
  let seen = 0;
  const visit = (directory: string, relative: string, depth: number): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(directory, {withFileTypes: true});
    } catch {
      // Not there, or not a folder: this run wrote nothing in it.
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (seen >= MAX_FOLDER_ENTRIES) return;
      seen++;
      if (entry.name.startsWith('.')) continue;
      const at = `${relative}/${entry.name}`;
      if (entry.isDirectory()) {
        if (depth < MAX_FOLDER_DEPTH) {
          visit(path.join(directory, entry.name), at, depth + 1);
        }
      } else if (entry.isFile() && isNamedAsText(entry.name)) {
        files.push(at);
      }
    }
  };
  visit(start, folder, 1);
  return files;
}

/**
 * The files that are a run's documents, however many: those it rendered as artifacts, then the text files in its own
 * folders, each by when it changed last and then by name. It names no file outside the repository, and gives one that
 * is reached only through a link out of it as not there.
 */
export function runDocuments(ctx: EngineContext, runId: RunId): RunDocuments {
  const listed = new Map<string, Pick<RunDocument, 'source' | 'artifact'>>();
  const rendered = queryEvents(ctx.store.db, {
    runId,
    kind: 'artifact.rendered',
    limit: MAX_RENDER_EVENTS,
  }).events;
  for (const event of rendered) {
    const {name, path: written} = event.payload;
    const file = typeof written === 'string' ? recordedFile(written) : null;
    if (file === null) continue;
    listed.set(file, {
      source: 'rendered',
      artifact:
        typeof name === 'string' ? truncate(name, MAX_ARTIFACT_CHARS) : null,
    });
  }
  const folders = runFolders(ctx, runId);
  for (const folder of folders) {
    for (const file of filesUnder(ctx.root, folder)) {
      if (!listed.has(file)) {
        listed.set(file, {source: 'folder', artifact: null});
      }
    }
  }
  const documents = [...listed].map(([file, known]): RunDocument => {
    const found = locate(ctx.root, file);
    return {
      file,
      ...known,
      bytes: found?.bytes ?? null,
      changedAt: found?.changedAt ?? null,
    };
  });
  const order = (document: RunDocument): string =>
    `${document.source === 'rendered' ? '0' : '1'}${document.changedAt ?? '9'}${document.file}`;
  documents.sort((a, b) => order(a).localeCompare(order(b)));
  return {folders, documents};
}

/** Reads a file `runDocuments` named, as it is on disk now. */
export function readRunDocument(
  ctx: EngineContext,
  file: string
): DocumentRead {
  const found = locate(ctx.root, file);
  if (found === null) return {state: 'gone'};
  if (found.bytes > MAX_DOCUMENT_BYTES) return {state: 'too-large'};
  let bytes: Buffer;
  try {
    bytes = fs.readFileSync(path.resolve(ctx.root, file));
  } catch (cause) {
    return {state: 'gone', cause};
  }
  // It may have grown since its size was read.
  return bytes.length > MAX_DOCUMENT_BYTES
    ? {state: 'too-large'}
    : {state: 'read', bytes};
}
