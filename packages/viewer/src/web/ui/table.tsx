/**
 * A data table, and the card that frames one.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `components/application/table/table.tsx`.
 */
import {
  ArrowDown,
  ChevronSelectorVertical,
  HelpCircle,
} from '@untitledui/icons';
import {
  createContext,
  isValidElement,
  useContext,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  Cell as AriaCell,
  Collection as AriaCollection,
  Column as AriaColumn,
  Group as AriaGroup,
  Row as AriaRow,
  Table as AriaTable,
  TableHeader as AriaTableHeader,
  composeRenderProps,
  type CellProps as AriaCellProps,
  type ColumnProps as AriaColumnProps,
  type RowProps as AriaRowProps,
  type TableHeaderProps as AriaTableHeaderProps,
  type TableProps as AriaTableProps,
} from 'react-aria-components';

import {Badge} from './badge.js';
import {cx} from './cx.js';
import {Tooltip, TooltipTrigger} from './tooltip.js';

/** The body of a `Table`: react-aria's `TableBody`, as it is. */
export {TableBody} from 'react-aria-components';

/** The densities a table comes in. */
export const TABLE_SIZES = ['sm', 'md'] as const;
/** One of the densities a table comes in. */
export type TableSize = (typeof TABLE_SIZES)[number];

/** The sides a column can be set to. */
export const TABLE_ALIGNS = ['left', 'right'] as const;
/** One of the sides a column can be set to. */
export type TableAlign = (typeof TABLE_ALIGNS)[number];

// The density a `TableCard` or a `Table` set for everything inside it;
// undefined outside both.
const TABLE_SIZE_CONTEXT = createContext<TableSize | undefined>(undefined);

export interface TableCardProps extends ComponentProps<'div'> {
  /** The density of the card and of the table inside it. Default `md`. */
  readonly size?: TableSize;
}

/** The rounded, bordered card around a `TableCardHeader` and a `Table`. */
export function TableCard({
  children,
  className,
  size = 'md',
  ...props
}: TableCardProps): ReactElement {
  return (
    <TABLE_SIZE_CONTEXT.Provider value={size}>
      <div
        {...props}
        className={cx(
          'overflow-hidden rounded-xl bg-primary shadow-xs ring-1 ring-secondary',
          className
        )}
      >
        {children}
      </div>
    </TABLE_SIZE_CONTEXT.Provider>
  );
}

export interface TableCardHeaderProps {
  readonly title: string;
  /**
   * Shown beside the title: an element is shown as it is, a string or a
   * number is put in a small gray badge.
   */
  readonly badge?: ReactNode;
  /** A line under the title. */
  readonly description?: string;
  /** Shown at the far end of the header: buttons, a search field. */
  readonly contentTrailing?: ReactNode;
  readonly className?: string;
}

/** The title bar of a `TableCard`. */
export function TableCardHeader({
  title,
  badge,
  description,
  contentTrailing,
  className,
}: TableCardHeaderProps): ReactElement {
  const size = useContext(TABLE_SIZE_CONTEXT) ?? 'md';
  const hasBadge = badge != null && badge !== false && badge !== '';

  return (
    <div
      className={cx(
        'relative flex flex-col items-start gap-4 border-b border-secondary bg-primary px-4 md:flex-row',
        size === 'sm' ? 'py-4 md:px-5' : 'py-5 md:px-6',
        className
      )}
    >
      <div className="flex flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <h2 className="text-md font-semibold text-primary">{title}</h2>
          {hasBadge &&
            (isValidElement(badge) ? (
              badge
            ) : (
              <Badge color="gray" size="sm" type="badge-modern">
                {badge}
              </Badge>
            ))}
        </div>
        {description && <p className="text-sm text-tertiary">{description}</p>}
      </div>
      {contentTrailing}
    </div>
  );
}

export interface TableProps extends AriaTableProps {
  /**
   * The density of the header, rows and cells. Default `md`. Inside a
   * `TableCard` the card's size is used instead.
   */
  readonly size?: TableSize;
}

/**
 * The table. It takes every react-aria `Table` prop: give it `aria-label`,
 * and `sortDescriptor` with `onSortChange` to sort. It scrolls sideways
 * when it is wider than its place.
 */
export function Table({
  className,
  size = 'md',
  ...props
}: TableProps): ReactElement {
  const inherited = useContext(TABLE_SIZE_CONTEXT);

  return (
    <TABLE_SIZE_CONTEXT.Provider value={inherited ?? size}>
      <div className="overflow-x-auto">
        <AriaTable
          {...props}
          className={composeRenderProps(className, value =>
            cx('w-full overflow-x-hidden', value)
          )}
        />
      </div>
    </TABLE_SIZE_CONTEXT.Provider>
  );
}

export interface TableHeaderProps<
  T extends object,
> extends AriaTableHeaderProps<T> {
  /** Whether a hairline is drawn under the header row. Default true. */
  readonly bordered?: boolean;
  /** The height of the header row. Default: the table's size. */
  readonly size?: TableSize;
}

/**
 * The header row. Its children are `TableHead`s, or with `columns` a
 * function rendering one for each column.
 */
export function TableHeader<T extends object>({
  columns,
  children,
  bordered = true,
  className,
  size: sizeProp,
  ...props
}: TableHeaderProps<T>): ReactElement {
  const inherited = useContext(TABLE_SIZE_CONTEXT);
  const size = sizeProp ?? inherited ?? 'md';

  return (
    <AriaTableHeader
      {...props}
      className={composeRenderProps(className, value =>
        cx(
          'relative bg-secondary',
          size === 'sm' ? 'h-9' : 'h-11',

          // The rule under the row is an `after` pseudo-element, so that it
          // takes up no space.
          bordered &&
            '[&>tr>th]:after:pointer-events-none [&>tr>th]:after:absolute [&>tr>th]:after:inset-x-0 [&>tr>th]:after:bottom-0 [&>tr>th]:after:h-px [&>tr>th]:after:bg-border-secondary [&>tr>th]:focus-visible:after:bg-transparent',

          value
        )
      )}
    >
      <AriaCollection items={columns}>{children}</AriaCollection>
    </AriaTableHeader>
  );
}

export interface TableHeadProps extends AriaColumnProps {
  /** The column's heading, drawn before any children. */
  readonly label?: string;
  /** Help shown in a tooltip from a help icon beside the heading. */
  readonly tooltip?: string;
  /**
   * The side the heading is set to. Default `left`; `right` for a column of
   * figures, whose cells are set to the right as well.
   */
  readonly align?: TableAlign;
}

/**
 * One column heading. It takes every react-aria `Column` prop: exactly one
 * column needs `isRowHeader`, and `allowsSorting` adds the sort arrow.
 */
export function TableHead({
  className,
  tooltip,
  label,
  align = 'left',
  children,
  ...props
}: TableHeadProps): ReactElement {
  const size = useContext(TABLE_SIZE_CONTEXT) ?? 'md';

  return (
    <AriaColumn
      {...props}
      className={composeRenderProps(className, (value, state) =>
        cx(
          'relative p-0 py-2 outline-hidden focus-visible:z-1 focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-bg-primary focus-visible:ring-inset',
          size === 'sm' ? 'px-5' : 'px-6',
          state.allowsSorting && 'cursor-pointer',
          value
        )
      )}
    >
      {state => (
        <AriaGroup
          className={cx(
            'flex items-center gap-1',
            align === 'right' && 'justify-end'
          )}
        >
          <div className="flex items-center gap-1">
            {label && (
              <span className="text-xs font-semibold whitespace-nowrap text-quaternary">
                {label}
              </span>
            )}
            {typeof children === 'function' ? children(state) : children}
          </div>

          {tooltip && (
            <Tooltip title={tooltip} placement="top">
              <TooltipTrigger className="cursor-pointer text-fg-quaternary transition duration-100 ease-linear hover:text-fg-quaternary_hover focus:text-fg-quaternary_hover">
                <HelpCircle className="size-4" />
              </TooltipTrigger>
            </Tooltip>
          )}

          {state.allowsSorting &&
            (state.sortDirection === undefined ? (
              <ChevronSelectorVertical
                size={12}
                strokeWidth={3}
                className="text-fg-quaternary"
              />
            ) : (
              <ArrowDown
                className={cx(
                  'size-3 stroke-[3px] text-fg-quaternary',
                  state.sortDirection === 'ascending' && 'rotate-180'
                )}
              />
            ))}
        </AriaGroup>
      )}
    </AriaColumn>
  );
}

export interface TableRowProps<T extends object> extends AriaRowProps<T> {
  /** Whether a selected row keeps a tinted background. Default true. */
  readonly highlightSelectedRow?: boolean;
  /** The height of the row. Default: the table's size. */
  readonly size?: TableSize;
}

/**
 * One row. Its children are `TableCell`s, or with `columns` a function
 * rendering one for each column. It takes every react-aria `Row` prop.
 */
export function TableRow<T extends object>({
  columns,
  children,
  className,
  highlightSelectedRow = true,
  size: sizeProp,
  ...props
}: TableRowProps<T>): ReactElement {
  const inherited = useContext(TABLE_SIZE_CONTEXT);
  const size = sizeProp ?? inherited ?? 'md';

  return (
    <AriaRow
      {...props}
      className={composeRenderProps(className, value =>
        cx(
          'relative outline-focus-ring transition-colors after:pointer-events-none hover:bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2',
          size === 'sm' ? 'h-14' : 'h-18',
          highlightSelectedRow && 'selected:bg-secondary',

          // The rule under the row is an `after` pseudo-element, so that it
          // takes up no space.
          '[&>td]:after:absolute [&>td]:after:inset-x-0 [&>td]:after:bottom-0 [&>td]:after:h-px [&>td]:after:w-full [&>td]:after:bg-border-secondary last:[&>td]:after:hidden [&>td]:focus-visible:after:opacity-0 focus-visible:[&>td]:after:opacity-0',

          value
        )
      )}
    >
      <AriaCollection items={columns}>{children}</AriaCollection>
    </AriaRow>
  );
}

export interface TableCellProps extends AriaCellProps {
  /** The padding of the cell. Default: the table's size. */
  readonly size?: TableSize;
  /** The side the cell's text is set to. Default `left`. */
  readonly align?: TableAlign;
}

/** One cell. It takes every react-aria `Cell` prop. */
export function TableCell({
  className,
  children,
  size: sizeProp,
  align = 'left',
  ...props
}: TableCellProps): ReactElement {
  const inherited = useContext(TABLE_SIZE_CONTEXT);
  const size = sizeProp ?? inherited ?? 'md';

  return (
    <AriaCell
      {...props}
      className={composeRenderProps(className, value =>
        cx(
          'relative text-sm text-tertiary outline-focus-ring focus-visible:z-1 focus-visible:outline-2 focus-visible:-outline-offset-2',
          size === 'sm' ? 'px-5 py-3' : 'px-6 py-4',
          align === 'right' && 'text-right',
          value
        )
      )}
    >
      {children}
    </AriaCell>
  );
}
