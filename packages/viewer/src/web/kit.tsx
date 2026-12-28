import {CommandLine as CopyLine, cx} from '@lilcaddie/ui';
import type {ReactElement, ReactNode} from 'react';

import type {RunView} from '../api.js';

import {ActButton, useActing} from './acting.js';
import {actionOf} from './actions.js';

const STEP_FILL: Readonly<Record<string, string>> = {
  done: 'bg-proceed',
  current: 'bg-linear-to-r from-proceed from-50% to-rule to-50%',
  waiting: 'bg-caution',
  stopped: 'bg-danger',
  ahead: 'bg-rule',
};

export function PhaseSteps({
  run,
  className,
}: {
  readonly run: RunView;
  readonly className?: string;
}): ReactElement | null {
  const phases = run.phases ?? [];
  if (phases.length === 0) return null;
  return (
    <span
      role="img"
      aria-label={`${phases.filter(phase => phase.state === 'done').length} of ${phases.length} phases passed`}
      className={cx('flex min-w-16 gap-0.5', className)}
    >
      {phases.map(phase => (
        <span
          key={phase.id}
          className={cx(
            'h-1 flex-1 rounded-full',
            STEP_FILL[phase.state] ?? 'bg-rule'
          )}
        />
      ))}
    </span>
  );
}

/** A command to copy, with the button that does the same beside it where this viewer acts. */
export function CommandLine({
  text,
  className,
}: {
  readonly text: string;
  readonly className?: string;
}): ReactElement {
  const acting = useActing();
  const shown = acting === null ? null : actionOf(text);
  if (shown === null) return <CopyLine text={text} className={className} />;
  return (
    <span
      className={cx(
        'inline-flex max-w-full min-w-0 flex-wrap items-center gap-2 align-middle',
        className
      )}
    >
      <ActButton shown={shown} command={text} />
      <span className="text-xs text-muted-foreground">or</span>
      <CopyLine text={text} />
    </span>
  );
}

export function Act({
  lead,
  command,
}: {
  readonly lead: ReactNode;
  readonly command: string;
}): ReactElement {
  return (
    <p className="flex min-w-0 flex-col gap-1.5 text-sm text-secondary-foreground sm:flex-row sm:items-center sm:gap-2">
      <span className="shrink-0">{lead}</span>
      <CommandLine text={command} />
    </p>
  );
}

export function Spinner(): ReactElement {
  return (
    <span
      aria-hidden
      className="size-5 shrink-0 animate-spin rounded-full border-2 border-border border-t-primary"
    />
  );
}

/** Stands where a page will be, until what it shows has been read. */
export function Loading({text}: {readonly text: string}): ReactElement {
  return (
    <main className="flex h-full items-center justify-center p-6">
      <div role="status">
        <h1 className="flex items-center gap-3 text-md text-muted-foreground">
          <Spinner />
          {text}
        </h1>
      </div>
    </main>
  );
}
