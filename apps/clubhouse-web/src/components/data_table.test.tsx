import axe from 'axe-core';
import {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {textsOf} from '../testing/page_parts.js';

import {type Column, DataTable} from './data_table.js';

interface Tool {
  readonly id: string;
  readonly name: string;
}

const COLUMNS: ReadonlyArray<Column<Tool>> = [
  {name: 'Tool', cell: ({id}) => <a href={`/tools/${id}`}>{id}</a>},
  {name: 'Called', cell: ({name}) => name},
];
const TOOLS: readonly Tool[] = [
  {id: 't_1', name: 'Saw'},
  {id: 't_2', name: 'Plane'},
];

let element: HTMLElement;
let root: Root;

beforeEach(() => {
  element = document.createElement('div');
  document.body.append(element);
  root = createRoot(element);
  act(() => {
    root.render(
      <DataTable
        label="Tools"
        columns={COLUMNS}
        rows={TOOLS}
        keyOf={({id}) => id}
      />
    );
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  element.remove();
});

const attributes = (
  selector: string,
  attribute: string
): Array<string | null> =>
  [...element.querySelectorAll(selector)].map(found =>
    found.getAttribute(attribute)
  );

describe('a table whose rows are cards in a narrow window', () => {
  it('shows a row for each thing, with a cell for each column in the columns’ order', () => {
    // Arrange
    const rows = [...element.querySelectorAll('tbody tr')];

    // Act
    const cells = rows.map(row => textsOf(row, 'td'));

    // Assert
    expect(textsOf(element, 'thead th')).toEqual(['Tool', 'Called']);
    expect(cells).toEqual([
      ['t_1', 'Saw'],
      ['t_2', 'Plane'],
    ]);
  });

  it('gives each cell the name of its column, and draws that beside it in a narrow window', () => {
    // Arrange
    const cells = [...element.querySelectorAll('tbody td')];

    // Act
    const drawn = cells.filter(cell =>
      cell.classList.contains('max-sm:before:content-[attr(data-label)]')
    );

    // Assert
    expect(attributes('tbody td', 'data-label')).toEqual([
      'Tool',
      'Called',
      'Tool',
      'Called',
    ]);
    expect(drawn).toEqual(cells);
  });

  it('keeps the roles of a table, which the layout as cards would take from it, and scopes each header to its column', () => {
    // Arrange
    const roles = (selector: string): Array<string | null> =>
      attributes(selector, 'role');

    // Act
    const found = {
      table: roles('table'),
      groups: roles('thead, tbody'),
      rows: roles('tr'),
      headers: roles('th'),
      scopes: attributes('th', 'scope'),
      cells: roles('td'),
    };

    // Assert
    expect(found).toEqual({
      table: ['table'],
      groups: ['rowgroup', 'rowgroup'],
      rows: ['row', 'row', 'row'],
      headers: ['columnheader', 'columnheader'],
      scopes: ['col', 'col'],
      cells: ['cell', 'cell', 'cell', 'cell'],
    });
  });

  it('sits in a box of its name that Tab reaches, so that it can be scrolled sideways by keyboard', () => {
    // Arrange
    const box = element.querySelector('table')?.parentElement;

    // Act
    const found = [
      box?.getAttribute('role'),
      box?.getAttribute('aria-label'),
      box?.tabIndex,
    ];

    // Assert
    expect(found).toEqual(['region', 'Tools', 0]);
  });

  it('passes the accessibility check', async () => {
    // Arrange
    const rules = {'color-contrast': {enabled: false}};

    // Act
    const report = await axe.run(element, {rules});

    // Assert
    expect(report.violations.map(violation => violation.id)).toEqual([]);
  });
});
