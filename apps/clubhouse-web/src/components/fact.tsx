import type {ReactElement, ReactNode} from 'react';

/** One thing known of a ticket or a run, with what it is called. */
export function Fact({
  name,
  children,
}: {
  readonly name: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{name}</dt>
      <dd className="min-w-0 text-sm break-words text-foreground">
        {children}
      </dd>
    </div>
  );
}
