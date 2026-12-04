import {File06} from '@untitledui/icons';
import {useEffect, useState, type ReactElement} from 'react';

import type {DocumentView, DocumentsView} from '../api.js';
import {readDocument} from './client.js';
import {fullTime} from './format.js';
import {RowList, Row, Section} from './kit.js';
import {MarkdownView, Written} from './markdown_view.js';
import {count} from './story.js';
import {Button, CloseButton, Dialog, Modal, ModalOverlay} from './ui/index.js';

const KILOBYTE = 1024;
const MARKDOWN = /\.(md|markdown)$/i;

function nameOf(file: string): string {
  return file.slice(file.lastIndexOf('/') + 1);
}

function sizeWords(bytes: number): string {
  return bytes < KILOBYTE
    ? count(bytes, 'byte')
    : `${(bytes / KILOBYTE).toFixed(bytes < 10 * KILOBYTE ? 1 : 0)} kB`;
}

function whereFrom(document: DocumentView): string {
  return document.source === 'rendered'
    ? `Written by lilcaddie from the record of this run${
        document.artifact === null ? '' : `, as “${document.artifact}”`
      }`
    : 'Written during the run, in its folder';
}

function standing(document: DocumentView): string {
  if (document.bytes === null) return 'No longer in the repository';
  if (!document.readable) {
    return `${sizeWords(document.bytes)}; too large, or not text, to read here`;
  }
  return `${sizeWords(document.bytes)}${
    document.changedAt === null
      ? ''
      : `, last changed ${fullTime(document.changedAt)}`
  }`;
}

type Loaded =
  | {readonly state: 'reading'}
  | {readonly state: 'read'; readonly text: string}
  | {readonly state: 'refused'; readonly problem: string};

function Reader({
  runId,
  document,
  onClose,
}: {
  readonly runId: string;
  readonly document: DocumentView;
  readonly onClose: () => void;
}): ReactElement {
  const [loaded, setLoaded] = useState<Loaded>({state: 'reading'});
  const marked = MARKDOWN.test(document.file);
  const [asWritten, setAsWritten] = useState(false);

  useEffect(() => {
    let current = true;
    setLoaded({state: 'reading'});
    readDocument(runId, document.file)
      .then(read => {
        if (current) setLoaded({state: 'read', text: read.text});
      })
      .catch((error: unknown) => {
        if (current) {
          setLoaded({
            state: 'refused',
            problem: error instanceof Error ? error.message : String(error),
          });
        }
      });
    return () => {
      current = false;
    };
  }, [runId, document.file]);

  return (
    <ModalOverlay
      isOpen
      isDismissable
      onOpenChange={open => {
        if (!open) onClose();
      }}
    >
      <Modal className="max-w-4xl ring-1 ring-secondary">
        <Dialog aria-label={`The document ${document.file}`}>
          <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-secondary bg-primary px-4 py-3 sm:px-6">
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 className="text-md font-semibold break-words text-primary">
                {nameOf(document.file)}
              </h2>
              <p className="text-sm text-tertiary">{whereFrom(document)}</p>
              <code className="text-xs break-all text-tertiary">
                {document.file}
              </code>
              {marked && loaded.state === 'read' && (
                <Button
                  size="xs"
                  color="link-color"
                  className="mt-1 self-start"
                  onPress={() => {
                    setAsWritten(shown => !shown);
                  }}
                >
                  {asWritten ? 'Show it laid out' : 'Show it as written'}
                </Button>
              )}
            </div>
            <CloseButton
              className="shrink-0"
              label="Close the document"
              onPress={onClose}
            />
          </header>
          <div className="flex min-w-0 flex-col gap-3 px-4 py-4 sm:px-6 sm:py-5">
            {loaded.state === 'reading' && (
              <p className="text-md text-tertiary">Reading the document…</p>
            )}
            {loaded.state === 'refused' && (
              <p role="alert" className="text-md break-words text-secondary">
                {loaded.problem}
              </p>
            )}
            {loaded.state === 'read' &&
              (loaded.text.trim() === '' ? (
                <p className="text-md text-tertiary">This document is empty.</p>
              ) : marked && !asWritten ? (
                <MarkdownView text={loaded.text} />
              ) : (
                <Written text={loaded.text} />
              ))}
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

const DESIGN_FILE = 'design.md';

/** The run's system design, laid out on the page with its diagrams drawn. */
export function SystemDesign({
  runId,
  documents,
}: {
  readonly runId: string;
  readonly documents: DocumentsView;
}): ReactElement | null {
  const design = documents.documents.find(
    document =>
      document.source === 'folder' &&
      document.readable &&
      nameOf(document.file) === DESIGN_FILE
  );
  const file = design?.file ?? null;
  const changedAt = design?.changedAt ?? null;
  const [loaded, setLoaded] = useState<Loaded>({state: 'reading'});

  useEffect(() => {
    if (file === null) return;
    let current = true;
    readDocument(runId, file)
      .then(read => {
        if (current) setLoaded({state: 'read', text: read.text});
      })
      .catch((error: unknown) => {
        if (current) {
          setLoaded({
            state: 'refused',
            problem: error instanceof Error ? error.message : String(error),
          });
        }
      });
    return () => {
      current = false;
    };
  }, [runId, file, changedAt]);

  if (design === undefined) return null;
  return (
    <Section
      title="System design"
      description={`What this run set out to build and how its parts fit, from a distance. This is the agent’s own account, in ${design.file}${
        changedAt === null ? '' : `, last changed ${fullTime(changedAt)}`
      }.`}
    >
      {loaded.state === 'reading' && (
        <p className="text-md text-tertiary">Reading the design…</p>
      )}
      {loaded.state === 'refused' && (
        <p role="alert" className="text-md break-words text-secondary">
          {loaded.problem}
        </p>
      )}
      {loaded.state === 'read' && (
        <div className="max-w-4xl">
          <MarkdownView text={loaded.text} />
        </div>
      )}
    </Section>
  );
}

export function Documents({
  runId,
  documents,
}: {
  readonly runId: string;
  readonly documents: DocumentsView;
}): ReactElement | null {
  const [open, setOpen] = useState<string | null>(null);
  const listed = documents.documents;
  if (listed.length === 0) return null;
  const reading = listed.find(document => document.file === open);
  return (
    <Section
      flush
      title="The documents it wrote"
      description={`${count(listed.length, 'document')}${
        documents.truncated ? ', the first of more' : ''
      }${
        documents.folders.length === 0
          ? ''
          : `. This run’s folder is ${documents.folders.join(' and ')}`
      }. Pick one to read it here.`}
    >
      <RowList label="The documents this run wrote">
        {listed.map(document => (
          <Row
            key={document.file}
            {...(document.readable
              ? {
                  onOpen: () => {
                    setOpen(document.file);
                  },
                  title: `Read ${document.file}`,
                }
              : {})}
          >
            <File06
              className="hidden size-5 shrink-0 text-fg-quaternary sm:block"
              aria-hidden
            />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-md font-semibold break-words text-primary">
                {nameOf(document.file)}
              </span>
              <span className="text-sm break-words text-tertiary">
                {whereFrom(document)}
              </span>
            </span>
            <span className="text-sm break-words text-tertiary sm:max-w-xs sm:text-right">
              {standing(document)}
            </span>
          </Row>
        ))}
      </RowList>
      {reading !== undefined && (
        <Reader
          runId={runId}
          document={reading}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </Section>
  );
}
