import {Buffer} from 'node:buffer';

import {canonicalJson, withoutSecrets, type RunId} from '@lilcaddie/shared';

import {getRun, type EngineContext} from '../engine/context.js';
import {
  MAX_DOCUMENTS,
  MAX_DOCUMENT_BYTES,
  MAX_DOCUMENT_NAME_CHARS,
  readRunDocument,
  runDocuments,
} from '../engine/run_documents.js';
import {toldText} from './link.js';

const DOCUMENTS_FORMAT = 'lilcaddie.documents/1';
const MAX_SET_BYTES = 16 * 1024 * 1024;
const MAX_LEFT_OUT = 1_000;
/** What the server takes in no name: a character a reader would not see, or a backslash. */
const NOT_IN_A_NAME = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\\]/u;
/** Stands for a name of which nothing is left once it is cleaned. */
const NO_NAME = '?';

/** Why a document is not in the set of its run, as the server reads it. */
const LEFT_OUT_WHYS = [
  'size',
  'not-text',
  'number',
  'gone',
  'name',
  'set-size',
] as const;
export type LeftOutWhy = (typeof LEFT_OUT_WHYS)[number];

interface SentDocument {
  readonly file: string;
  readonly text: string;
}

export interface LeftOutDocument {
  readonly file: string;
  readonly why: LeftOutWhy;
}

interface Gathered {
  readonly documents: readonly SentDocument[];
  readonly leftOut: readonly LeftOutDocument[];
}

/** The documents of a run as they leave: the text that is sent, and how many documents it holds. */
export interface DocumentSet {
  readonly body: string;
  readonly count: number;
}

/** What would be sent of a run's documents, each with the size of its text as sent. */
export interface DocumentsPreview {
  readonly documents: ReadonlyArray<{
    readonly file: string;
    readonly bytes: number;
  }>;
  readonly leftOut: readonly LeftOutDocument[];
}

const bytesOf = (text: string): number => Buffer.byteLength(text, 'utf8');

/** The text with U+FFFD for each half of a character, which neither UTF-8 nor the server's storage holds. */
const ofWholeCharacters = (text: string): string =>
  Buffer.from(text, 'utf8').toString('utf8');

const mayBeNamed = (file: string): boolean =>
  file.length <= MAX_DOCUMENT_NAME_CHARS && !NOT_IN_A_NAME.test(file);

function leftOutFor(file: string, why: LeftOutWhy): LeftOutDocument {
  if (mayBeNamed(file)) return {file, why};
  const cleaned = ofWholeCharacters(toldText(file));
  return {file: cleaned === '' ? NO_NAME : cleaned, why};
}

/** The bytes as text, without a byte order mark; null where they are not text. */
function textIn(bytes: Buffer): string | null {
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  } catch {
    return null;
  }
}

function gatherOne(
  ctx: EngineContext,
  file: string,
  place: number
): SentDocument | LeftOutDocument {
  if (place >= MAX_DOCUMENTS) return leftOutFor(file, 'number');
  if (!mayBeNamed(file)) return leftOutFor(file, 'name');
  const read = readRunDocument(ctx, file);
  if (read.state === 'gone') return leftOutFor(file, 'gone');
  if (read.state === 'too-large') return leftOutFor(file, 'size');
  const written = textIn(read.bytes);
  if (written === null) return leftOutFor(file, 'not-text');
  const text = ofWholeCharacters(withoutSecrets(written));
  // What stands for a secret or for half a character can be longer than it was.
  return bytesOf(text) > MAX_DOCUMENT_BYTES
    ? leftOutFor(file, 'size')
    : {file, text};
}

const setText = (runId: RunId, {documents, leftOut}: Gathered): string =>
  canonicalJson({
    format: DOCUMENTS_FORMAT,
    run: runId,
    documents,
    leftOut,
  });

/** The bytes the entries of a list take in canonical JSON, with the commas between them. */
const listBytes = (sizes: readonly number[]): number =>
  sizes.reduce((sum, size) => sum + size, 0) + Math.max(0, sizes.length - 1);

/** Leaves out documents from the end of the list until the set is no larger than the server takes. */
function withinSetSize(
  runId: RunId,
  entries: ReadonlyArray<SentDocument | LeftOutDocument>
): Gathered {
  const empty = bytesOf(setText(runId, {documents: [], leftOut: []}));
  const sized = entries.map(entry => ({
    entry,
    size: bytesOf(canonicalJson(entry)),
  }));
  const partsOf = (): {
    readonly held: Array<{entry: SentDocument; size: number}>;
    readonly out: Array<{entry: LeftOutDocument; size: number}>;
  } => {
    const held = [];
    const out = [];
    for (const {entry, size} of sized) {
      if ('text' in entry) held.push({entry, size});
      else if (out.length < MAX_LEFT_OUT) out.push({entry, size});
    }
    return {held, out};
  };
  for (;;) {
    const {held, out} = partsOf();
    const bytes =
      empty +
      listBytes(held.map(({size}) => size)) +
      listBytes(out.map(({size}) => size));
    const last = sized.findLastIndex(({entry}) => 'text' in entry);
    const dropped = sized[last];
    if (bytes <= MAX_SET_BYTES || dropped === undefined) {
      return {
        documents: held.map(({entry}) => entry),
        leftOut: out.map(({entry}) => entry),
      };
    }
    const entry = leftOutFor(dropped.entry.file, 'set-size');
    sized[last] = {entry, size: bytesOf(canonicalJson(entry))};
  }
}

function gathered(ctx: EngineContext, runId: RunId): Gathered {
  const {documents} = runDocuments(ctx, runId);
  return withinSetSize(
    runId,
    documents.map(({file}, place) => gatherOne(ctx, file, place))
  );
}

/** The documents of a run in this checkout's tables, as they are on disk now; null where it has none. */
export function documentSetOf(
  ctx: EngineContext,
  runId: RunId
): DocumentSet | null {
  const found = gathered(ctx, runId);
  if (found.documents.length === 0 && found.leftOut.length === 0) return null;
  return {body: setText(runId, found), count: found.documents.length};
}

/** What would be sent of a run's documents as they are on disk now, sending nothing. */
export function documentsPreview(
  ctx: EngineContext,
  runId: RunId
): DocumentsPreview {
  const {documents, leftOut} = gathered(ctx, getRun(ctx, runId).id);
  return {
    documents: documents.map(({file, text}) => ({file, bytes: bytesOf(text)})),
    leftOut,
  };
}
