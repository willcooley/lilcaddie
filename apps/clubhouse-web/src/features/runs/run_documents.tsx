import {CountBadge, Section} from '@lilcaddie/ui';
import type {ReactElement, ReactNode} from 'react';

import type {DocumentsOfRun} from '../../api/clubhouse_api.js';
import {Identifier, Shown, When} from '../../components/page_parts.js';
import {useAsked} from '../../hooks/asked.js';
import {useClubhouse} from '../../hooks/clubhouse.js';
import {documentPageOf, runPageOf} from '../../routing/addresses.js';

type LeftOut = DocumentsOfRun['leftOut'][number];

const WHY_LEFT_OUT: Readonly<Record<LeftOut['why'], string>> = {
  size: 'larger than 512 KiB',
  'not-text': 'not text',
  number: 'after the first 80 documents',
  gone: 'no longer there when the documents were sent',
  name: 'its name is too long, or holds what cannot be shown',
  'set-size': 'past the 16 MiB a run’s documents may take together',
};

const KILOBYTE = 1_000;

function sizeInWords(bytes: number): string {
  if (bytes === 1) return '1 byte';
  return bytes < KILOBYTE
    ? `${bytes} bytes`
    : `${(bytes / KILOBYTE).toFixed(1)} kB`;
}

/** A file, and what is said of it. */
function FileLine({
  name,
  children,
}: {
  readonly name: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <li className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2">
      <span className="min-w-0 break-words">{name}</span>{' '}
      <span className="text-muted-foreground">{children}</span>
    </li>
  );
}

function FileList({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <ul
      role="list"
      aria-label={label}
      className="flex min-w-0 flex-col divide-y divide-border text-sm"
    >
      {children}
    </ul>
  );
}

function Received({
  checkout,
  run,
  received: {receivedAt, documents, leftOut},
}: {
  readonly checkout: string;
  readonly run: string;
  readonly received: DocumentsOfRun;
}): ReactElement {
  if (receivedAt === null) {
    return (
      <p className="text-sm text-foreground">
        No documents were received for this run.
      </p>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {documents.length === 0 ? (
        <p className="text-sm text-foreground">
          Every document of this run was left out.
        </p>
      ) : (
        <FileList label="Documents">
          {documents.map(({file, bytes}) => (
            <FileLine
              key={file}
              name={
                <a
                  href={documentPageOf(checkout, run, file)}
                  className="text-accent-strong underline-offset-4 hover:underline"
                >
                  <Identifier>{file}</Identifier>
                </a>
              }
            >
              {sizeInWords(bytes)}
            </FileLine>
          ))}
        </FileList>
      )}
      {leftOut.length > 0 && (
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">Left out</h3>
          <FileList label="Left out">
            {leftOut.map(({file, why}, place) => (
              <FileLine
                key={`${place} ${file}`}
                name={<Identifier>{file}</Identifier>}
              >
                {WHY_LEFT_OUT[why]}
              </FileLine>
            ))}
          </FileList>
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        As they were when the checkout sent them: received{' '}
        <When at={receivedAt} />.
      </p>
    </div>
  );
}

/** The documents a run wrote, where its checkout sent them: asked for beside the run, so that the page does not wait for them. */
export function RunDocuments({
  checkout,
  run,
}: {
  readonly checkout: string;
  readonly run: string;
}): ReactElement {
  const {api} = useClubhouse();
  const held = useAsked(runPageOf(checkout, run), () =>
    api.documentsOf(checkout, run)
  );
  const count =
    held.error === undefined ? (held.value?.documents.length ?? 0) : 0;
  return (
    <Section
      title="Documents"
      {...(count === 0 ? {} : {badge: <CountBadge value={count} />})}
    >
      <Shown asked={held} loading="Loading the documents…">
        {received => (
          <Received checkout={checkout} run={run} received={received} />
        )}
      </Shown>
    </Section>
  );
}
