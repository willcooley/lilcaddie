import {ButtonLink} from '@lilcaddie/ui';
import type {ReactElement} from 'react';

import {isNotFound} from '../../api/clubhouse_api.js';
import {
  Identifier,
  PageFrame,
  Problem,
  Shown,
} from '../../components/page_parts.js';
import {useAsked} from '../../hooks/asked.js';
import {useClubhouse, usePlace} from '../../hooks/clubhouse.js';
import {
  areaPageOf,
  CHECKOUT_PARAMETER,
  documentPageOf,
  documentWantedIn,
  RUN_PARAMETER,
  runPageOf,
  RUNS,
} from '../../routing/addresses.js';
import type {PageProps} from '../../routing/router.js';

import {WrittenText} from './run_parts.js';

function WayBack({
  checkout,
  run,
}: {
  readonly checkout: string;
  readonly run: string;
}): ReactElement {
  return (
    <nav aria-label="Way back" className="flex flex-wrap gap-2">
      <ButtonLink variant="ghost" size="lg" href={areaPageOf(RUNS)}>
        {RUNS.name}
      </ButtonLink>
      <ButtonLink
        variant="outline"
        size="lg"
        href={runPageOf(checkout, run)}
        className="h-auto min-h-9 min-w-0 shrink whitespace-normal"
      >
        <span>
          Run <Identifier>{run}</Identifier>
        </span>
      </ButtonLink>
    </nav>
  );
}

/** One document of a run: its text as it was sent, with nothing in it made into markup. */
export function DocumentPage({parts}: PageProps): ReactElement {
  const {api} = useClubhouse();
  const file = documentWantedIn(usePlace().query);
  const checkout = parts[CHECKOUT_PARAMETER] ?? '';
  const run = parts[RUN_PARAMETER] ?? '';
  const held = useAsked(
    file === undefined ? null : documentPageOf(checkout, run, file),
    () => api.documentText(checkout, run, file ?? '')
  );
  return (
    <PageFrame
      wide
      title={file === undefined ? 'Document' : <Identifier>{file}</Identifier>}
      actions={<WayBack checkout={checkout} run={run} />}
    >
      {file === undefined || isNotFound(held.error) ? (
        <Problem>The server holds no such document of this run.</Problem>
      ) : (
        <Shown asked={held} loading="Loading the document…">
          {({text}) =>
            text === '' ? (
              <p className="text-sm text-foreground">This document is empty.</p>
            ) : (
              <WrittenText text={text} file />
            )
          }
        </Shown>
      )}
    </PageFrame>
  );
}
