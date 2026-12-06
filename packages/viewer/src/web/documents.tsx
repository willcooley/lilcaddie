import {FileTextIcon, XIcon} from 'lucide-react';
import {useEffect, useState, type ReactElement} from 'react';

import type {DocumentView, DocumentsView} from '../api.js';
import {readDocument} from './client.js';
import {fullTime} from './format.js';
import {RowList, Row, Section} from './kit.js';
import {MarkdownView, Written} from './markdown_view.js';
import {count} from './story.js';
import {Button, Dialog, DialogClose, DialogContent} from './ui/index.js';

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
    <Dialog
      open
      onOpenChange={open => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        aria-label={`The document ${document.file}`}
        showCloseButton={false}
        className="block gap-0 p-0 sm:max-w-4xl"
      >
        <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-border bg-card px-4 py-3 sm:px-6">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="text-md font-semibold break-words text-foreground">
              {nameOf(document.file)}
            </h2>
            <p className="text-sm text-muted-foreground">
              {whereFrom(document)}
            </p>
            <code className="text-xs break-all text-muted-foreground">
              {document.file}
            </code>
            {marked && loaded.state === 'read' && (
              <Button
                size="xs"
                variant="link"
                className="mt-1 self-start"
                onClick={() => {
                  setAsWritten(shown => !shown);
                }}
              >
                {asWritten ? 'Show it laid out' : 'Show it as written'}
              </Button>
            )}
          </div>
          <DialogClose
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Close the document"
                className="shrink-0"
              />
            }
          >
            <XIcon aria-hidden />
          </DialogClose>
        </header>
        <div className="flex min-w-0 flex-col gap-3 px-4 py-4 sm:px-6 sm:py-5">
          {loaded.state === 'reading' && (
            <p className="text-md text-muted-foreground">
              Reading the document…
            </p>
          )}
          {loaded.state === 'refused' && (
            <p
              role="alert"
              className="text-md break-words text-secondary-foreground"
            >
              {loaded.problem}
            </p>
          )}
          {loaded.state === 'read' &&
            (loaded.text.trim() === '' ? (
              <p className="text-md text-muted-foreground">
                This document is empty.
              </p>
            ) : marked && !asWritten ? (
              <MarkdownView text={loaded.text} />
            ) : (
              <Written text={loaded.text} />
            ))}
        </div>
      </DialogContent>
    </Dialog>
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
        <p className="text-md text-muted-foreground">Reading the design…</p>
      )}
      {loaded.state === 'refused' && (
        <p
          role="alert"
          className="text-md break-words text-secondary-foreground"
        >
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
            <FileTextIcon
              className="hidden size-5 shrink-0 text-unlit sm:block"
              aria-hidden
            />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-md font-semibold break-words text-foreground">
                {nameOf(document.file)}
              </span>
              <span className="text-sm break-words text-muted-foreground">
                {whereFrom(document)}
              </span>
            </span>
            <span className="text-sm break-words text-muted-foreground sm:max-w-xs sm:text-right">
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
