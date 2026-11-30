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

export {TableBody} from 'react-aria-components';

export const TABLE_SIZES = ['sm', 'md'] as const;
export type TableSize = (typeof TABLE_SIZES)[number];

export const TABLE_ALIGNS = ['left', 'right'] as const;
export type TableAlign = (typeof TABLE_ALIGNS)[number];

const TABLE_SIZE_CONTEXT = createContext<TableSize | undefined>(undefined);

export interface TableCardProps extends ComponentProps<'div'> {
  readonly size?: TableSize;
}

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
  readonly badge?: ReactNode;
  readonly description?: string;
  readonly contentTrailing?: ReactNode;
  readonly className?: string;
}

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
  readonly size?: TableSize;
}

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
  readonly bordered?: boolean;
  readonly size?: TableSize;
}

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
  readonly label?: string;
  readonly tooltip?: string;
  readonly align?: TableAlign;
}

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
  readonly highlightSelectedRow?: boolean;
  readonly size?: TableSize;
}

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
  readonly size?: TableSize;
  readonly align?: TableAlign;
}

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
