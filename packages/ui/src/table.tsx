/**
 * The table: the browser's own, in a container that scrolls sideways when
 * the table is wider than its place.
 *
 * Ported from shadcn/ui (MIT, see LICENSE-shadcn-ui.txt): `table`, Base UI
 * edition. Two things are lilcaddie's own: `TableRowHead`, the cell that
 * names its row, and `align` on a cell, for a column of figures.
 */
import type {ComponentProps, ReactElement} from 'react';

import {cx} from './cx.js';

export const TABLE_ALIGNS = ['left', 'right'] as const;
export type TableAlign = (typeof TABLE_ALIGNS)[number];

export interface TableHeadProps extends Omit<ComponentProps<'th'>, 'align'> {
  readonly align?: TableAlign;
}

export interface TableCellProps extends Omit<ComponentProps<'td'>, 'align'> {
  readonly align?: TableAlign;
}

export interface TableProps extends ComponentProps<'table'> {
  /** Names the box the table scrolls in, which the keyboard can then reach to scroll it. */
  readonly label?: string;
}

export function Table({className, label, ...props}: TableProps): ReactElement {
  return (
    <div
      data-slot="table-container"
      className={cx(
        'relative w-full overflow-x-auto',
        label !== undefined && 'outline-ring focus-visible:outline-2'
      )}
      {...(label === undefined
        ? {}
        : {role: 'region', 'aria-label': label, tabIndex: 0})}
    >
      <table
        data-slot="table"
        className={cx('w-full caption-bottom text-sm', className)}
        {...props}
      />
    </div>
  );
}

export function TableHeader({
  className,
  ...props
}: ComponentProps<'thead'>): ReactElement {
  return (
    <thead
      data-slot="table-header"
      className={cx('bg-background [&_tr]:border-b', className)}
      {...props}
    />
  );
}

export function TableBody({
  className,
  ...props
}: ComponentProps<'tbody'>): ReactElement {
  return (
    <tbody
      data-slot="table-body"
      className={cx('[&_tr:last-child]:border-0', className)}
      {...props}
    />
  );
}

export function TableRow({
  className,
  ...props
}: ComponentProps<'tr'>): ReactElement {
  return (
    <tr
      data-slot="table-row"
      className={cx(
        'border-b border-border transition-colors hover:bg-muted/50',
        className
      )}
      {...props}
    />
  );
}

export function TableHead({
  className,
  align = 'left',
  ...props
}: TableHeadProps): ReactElement {
  return (
    <th
      scope="col"
      data-slot="table-head"
      className={cx(
        'h-9 px-4 text-left align-middle text-xs font-semibold whitespace-nowrap text-muted-foreground',
        align === 'right' && 'text-right',
        className
      )}
      {...props}
    />
  );
}

export function TableRowHead({
  className,
  align = 'left',
  ...props
}: TableHeadProps): ReactElement {
  return (
    <th
      scope="row"
      data-slot="table-row-head"
      className={cx(
        'px-4 py-3 text-left align-middle text-sm font-normal text-muted-foreground',
        align === 'right' && 'text-right',
        className
      )}
      {...props}
    />
  );
}

export function TableCell({
  className,
  align = 'left',
  ...props
}: TableCellProps): ReactElement {
  return (
    <td
      data-slot="table-cell"
      className={cx(
        'px-4 py-3 align-middle text-sm text-muted-foreground',
        align === 'right' && 'text-right',
        className
      )}
      {...props}
    />
  );
}
