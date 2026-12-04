import * as fs from 'node:fs';
import * as path from 'node:path';

import type {Engine} from '@lilcaddie/core';
import {
  LilCaddieError,
  NAME_PATTERN,
  isInside,
  parseId,
  stripBom,
  truncate,
  type RunId,
} from '@lilcaddie/shared';

import type {DocumentTextView, DocumentView, DocumentsView} from './api.js';

export const MAX_DOCUMENTS = 80;
export const MAX_DOCUMENT_BYTES = 512 * 1024;
const MAX_FOLDER_DEPTH = 3;
const MAX_FOLDER_ENTRIES = 500;
const MAX_FILE_CHARS = 400;
const MAX_RENDER_EVENTS = 500;

const TEXT = /\.(md|markdown|txt|json|ya?ml|csv|log|diff|patch)$/i;

function recordedFile(file: string): string | null {
  const written = file.trim().replaceAll('\\', '/');
  if (
    written === '' ||
    written.length > MAX_FILE_CHARS ||
    written.startsWith('/') ||
    /^[a-z]:/i.test(written)
  ) {
    return null;
  }
  const clean = path.posix.normalize(written);
  return clean.split('/').includes('..') ? null : clean;
}

interface Found {
  readonly bytes: number;
  readonly changedAt: string;
}

function locate(root: string, file: string): Found | null {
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
    return null;
  }
}

function runFolders(engine: Engine, runId: RunId): string[] {
  const named = engine.outputsFor(runId)['slug'];
  if (typeof named !== 'string' || !NAME_PATTERN.test(named)) return [];
  const loop = engine.getRun(runId).loop;
  if (!engine.loopNames().includes(loop)) return [];
  const areas = new Set<string>();
  for (const phase of engine.loop(loop).phases) {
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
      } else if (entry.isFile() && TEXT.test(entry.name)) {
        files.push(at);
      }
    }
  };
  visit(start, folder, 1);
  return files;
}

export function documentsView(
  engine: Engine,
  root: string,
  runId: RunId
): DocumentsView {
  const listed = new Map<string, Pick<DocumentView, 'source' | 'artifact'>>();
  const rendered = engine.queryLedger({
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
      artifact: typeof name === 'string' ? truncate(name, 120) : null,
    });
  }
  const folders = runFolders(engine, runId);
  for (const folder of folders) {
    for (const file of filesUnder(root, folder)) {
      if (!listed.has(file))
        listed.set(file, {source: 'folder', artifact: null});
    }
  }
  const documents = [...listed].map(([file, known]): DocumentView => {
    const found = locate(root, file);
    return {
      file,
      ...known,
      bytes: found?.bytes ?? null,
      changedAt: found?.changedAt ?? null,
      readable:
        found !== null && TEXT.test(file) && found.bytes <= MAX_DOCUMENT_BYTES,
    };
  });
  const order = (document: DocumentView): string =>
    `${document.source === 'rendered' ? '0' : '1'}${document.changedAt ?? '9'}${document.file}`;
  documents.sort((a, b) => order(a).localeCompare(order(b)));
  return {
    folders,
    documents: documents.slice(0, MAX_DOCUMENTS),
    truncated: documents.length > MAX_DOCUMENTS,
  };
}

export function readDocument(
  engine: Engine,
  root: string,
  rawId: string,
  rawFile: string
): DocumentTextView {
  const runId = parseId('run', rawId);
  const missing = (): LilCaddieError =>
    new LilCaddieError(
      `That run has no document "${truncate(rawFile, 200)}" that can be shown.`,
      {
        code: 'E_NOT_FOUND',
        hint: 'Open the run’s page: it lists the documents that can be read. One that was deleted or moved after the run, is not text, or is larger than the viewer shows, cannot be.',
      }
    );
  const document = documentsView(engine, root, runId).documents.find(
    found => found.file === rawFile
  );
  if (document?.readable !== true) throw missing();
  const absolute = path.resolve(root, document.file);
  if (!isInside(root, absolute)) throw missing();
  let bytes: Buffer;
  try {
    bytes = fs.readFileSync(absolute);
  } catch (error) {
    throw new LilCaddieError(missing().message, {
      code: 'E_NOT_FOUND',
      hint: 'It was there a moment ago and could not be read. Open the run’s page again.',
      cause: error,
    });
  }
  if (bytes.length > MAX_DOCUMENT_BYTES || bytes.includes(0)) throw missing();
  return {
    file: document.file,
    text: stripBom(bytes.toString('utf8')),
    bytes: bytes.length,
  };
}
