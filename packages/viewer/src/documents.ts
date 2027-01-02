import {
  MAX_DOCUMENTS,
  MAX_DOCUMENT_BYTES,
  MAX_DOCUMENT_NAME_CHARS,
  isNamedAsText,
  type Engine,
} from '@lilcaddie/core';
import {
  LilCaddieError,
  parseId,
  stripBom,
  truncate,
  type RunId,
} from '@lilcaddie/shared';

import type {DocumentTextView, DocumentView, DocumentsView} from './api.js';

export {MAX_DOCUMENTS, MAX_DOCUMENT_BYTES} from '@lilcaddie/core';

export function documentsView(
  engine: Engine,
  _root: string,
  runId: RunId
): DocumentsView {
  const {folders, documents: found} = engine.runDocuments(runId);
  const documents = found.filter(
    ({file}) => file.length <= MAX_DOCUMENT_NAME_CHARS
  );
  return {
    folders: [...folders],
    documents: documents
      .slice(0, MAX_DOCUMENTS)
      .map((document): DocumentView => ({
        ...document,
        readable:
          document.bytes !== null &&
          isNamedAsText(document.file) &&
          document.bytes <= MAX_DOCUMENT_BYTES,
      })),
    truncated: documents.length > MAX_DOCUMENTS,
  };
}

export function readDocument(
  engine: Engine,
  _root: string,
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
  const document = documentsView(engine, _root, runId).documents.find(
    found => found.file === rawFile
  );
  if (document?.readable !== true) throw missing();
  const read = engine.readRunDocument(document.file);
  if (read.state === 'gone' && read.cause !== undefined) {
    throw new LilCaddieError(missing().message, {
      code: 'E_NOT_FOUND',
      hint: 'It was there a moment ago and could not be read. Open the run’s page again.',
      cause: read.cause,
    });
  }
  if (read.state !== 'read' || read.bytes.includes(0)) throw missing();
  const {bytes} = read;
  return {
    file: document.file,
    text: stripBom(bytes.toString('utf8')),
    bytes: bytes.length,
  };
}
