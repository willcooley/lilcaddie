import {
  Table,
  TableBody,
  TableCell,
  TableCard,
  TableHead,
  TableHeader,
  TableRow,
} from '@lilcaddie/ui';
import type {ReactElement, ReactNode} from 'react';

export interface Column<Row> {
  readonly name: string;
  readonly cell: (row: Row) => ReactNode;
}

/**
 * A table whose rows are cards in a narrow window, each cell with its column's name beside it.
 * Its roles are written out, since a browser drops those of a table laid out as anything else.
 */
export function DataTable<Row>({
  label,
  columns,
  rows,
  keyOf,
}: {
  readonly label: string;
  readonly columns: ReadonlyArray<Column<Row>>;
  readonly rows: readonly Row[];
  readonly keyOf: (row: Row) => string;
}): ReactElement {
  return (
    <TableCard>
      <Table label={label} role="table" className="max-sm:block">
        <TableHeader role="rowgroup" className="max-sm:sr-only">
          <TableRow role="row">
            {columns.map(({name}) => (
              <TableHead key={name} role="columnheader">
                {name}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody role="rowgroup" className="max-sm:block">
          {rows.map(row => (
            <TableRow
              key={keyOf(row)}
              role="row"
              className="max-sm:block max-sm:py-2"
            >
              {columns.map(({name, cell}) => (
                <TableCell
                  key={name}
                  role="cell"
                  data-label={name}
                  className="max-sm:grid max-sm:grid-cols-[7rem_minmax(0,1fr)] max-sm:gap-3 max-sm:py-1.5 max-sm:before:font-medium max-sm:before:text-muted-foreground max-sm:before:content-[attr(data-label)]"
                >
                  <div className="min-w-0 text-foreground max-sm:**:data-[slot=badge]:h-auto max-sm:**:data-[slot=badge]:whitespace-normal">
                    {cell(row)}
                  </div>
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableCard>
  );
}
