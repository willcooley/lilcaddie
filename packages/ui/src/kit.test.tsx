import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it} from 'vitest';

import {
  BADGE_VARIANTS,
  CommandLine,
  Empty,
  Page,
  RowPick,
  SortHead,
  BUTTON_SIZES,
  BUTTON_VARIANTS,
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHead,
} from './index.js';

function classesOf(markup: string): readonly string[] {
  return (/class="([^"]*)"/.exec(markup)?.[1] ?? '').split(' ');
}

describe('the button', () => {
  it('is a control the keyboard can reach: the browser’s own button', () => {
    // Arrange
    const button = <Button>Start</Button>;

    // Act
    const markup = renderToStaticMarkup(button);

    // Assert
    expect({
      element: markup.slice(0, 7),
      slot: markup.includes('data-slot="button"'),
      label: markup.endsWith('>Start</button>'),
    }).toEqual({element: '<button', slot: true, label: true});
  });

  it('shows a visible focus mark when it has keyboard focus', () => {
    // Arrange
    const button = <Button>Start</Button>;

    // Act
    const classes = classesOf(renderToStaticMarkup(button));

    // Assert
    expect(
      ['focus-visible:ring-3', 'focus-visible:ring-ring/50'].filter(name =>
        classes.includes(name)
      )
    ).toEqual(['focus-visible:ring-3', 'focus-visible:ring-ring/50']);
  });

  it('is offered in the open kit’s variants', () => {
    // Arrange
    const variants = BUTTON_VARIANTS;

    // Act
    const names = [...variants];

    // Assert
    expect(names).toEqual([
      'default',
      'outline',
      'secondary',
      'ghost',
      'destructive',
      'link',
    ]);
  });

  it('is offered in the open kit’s sizes', () => {
    // Arrange
    const sizes = BUTTON_SIZES;

    // Act
    const names = [...sizes];

    // Assert
    expect(names).toEqual([
      'default',
      'xs',
      'sm',
      'lg',
      'icon',
      'icon-xs',
      'icon-sm',
      'icon-lg',
    ]);
  });

  it('draws the destructive variant in the palette’s danger colour', () => {
    // Arrange
    const button = <Button variant="destructive">Stop</Button>;

    // Act
    const classes = classesOf(renderToStaticMarkup(button));

    // Assert
    expect(classes.includes('text-destructive')).toBe(true);
  });
});

describe('the badge', () => {
  it('is offered in the open kit’s variants and lilcaddie’s two', () => {
    // Arrange
    const variants = BADGE_VARIANTS;

    // Act
    const names = [...variants];

    // Assert
    expect(names).toEqual([
      'default',
      'secondary',
      'destructive',
      'outline',
      'success',
      'warning',
    ]);
  });

  it('draws success in the palette’s proceed colour', () => {
    // Arrange
    const badge = <Badge variant="success">passed</Badge>;

    // Act
    const classes = classesOf(renderToStaticMarkup(badge));

    // Assert
    expect(classes.includes('text-proceed-strong')).toBe(true);
  });

  it('draws warning in the palette’s caution colour', () => {
    // Arrange
    const badge = <Badge variant="warning">waiting</Badge>;

    // Act
    const classes = classesOf(renderToStaticMarkup(badge));

    // Assert
    expect(classes.includes('text-caution-strong')).toBe(true);
  });

  it('shows the text it is given', () => {
    // Arrange
    const badge = <Badge variant="secondary">3 runs</Badge>;

    // Act
    const markup = renderToStaticMarkup(badge);

    // Assert
    expect({
      element: markup.slice(0, 5),
      text: markup.endsWith('>3 runs</span>'),
    }).toEqual({element: '<span', text: true});
  });
});

describe('the table', () => {
  it('scrolls inside itself, so a wide table never widens the page', () => {
    // Arrange
    const table = (
      <Table aria-label="Readings">
        <TableBody>
          <TableRow>
            <TableCell>1</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    );

    // Act
    const markup = renderToStaticMarkup(table);

    // Assert
    expect(
      markup.startsWith(
        '<div data-slot="table-container" class="relative w-full overflow-x-auto"><table '
      )
    ).toBe(true);
  });

  it('is the browser’s own table, named for a screen reader', () => {
    // Arrange
    const table = (
      <Table aria-label="Readings">
        <TableHeader>
          <TableRow>
            <TableHead>Time</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>09:00</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    );

    // Act
    const markup = renderToStaticMarkup(table);

    // Assert
    expect({
      named: markup.includes('aria-label="Readings"'),
      head: markup.includes('<thead data-slot="table-header"'),
      heading: markup.includes('>Time</th>'),
      cell: markup.includes('>09:00</td>'),
    }).toEqual({named: true, head: true, heading: true, cell: true});
  });

  it('keeps each row’s header as a header of that row', () => {
    // Arrange
    const row = (
      <table>
        <tbody>
          <tr>
            <TableRowHead>claude</TableRowHead>
          </tr>
        </tbody>
      </table>
    );

    // Act
    const markup = renderToStaticMarkup(row);

    // Assert
    expect({
      header: markup.includes('<th scope="row" data-slot="table-row-head"'),
      text: markup.includes('>claude</th>'),
    }).toEqual({header: true, text: true});
  });
});

describe('the card a table sits in', () => {
  it('shows its title', () => {
    // Arrange
    const card = (
      <Card>
        <CardHeader>
          <CardTitle>Agents</CardTitle>
        </CardHeader>
      </Card>
    );

    // Act
    const markup = renderToStaticMarkup(card);

    // Assert
    expect({
      card: markup.startsWith('<div data-slot="card"'),
      title: markup.includes('>Agents</div>'),
    }).toEqual({card: true, title: true});
  });

  it('is drawn on the palette’s panel colour', () => {
    // Arrange
    const card = <Card>body</Card>;

    // Act
    const classes = classesOf(renderToStaticMarkup(card));

    // Assert
    expect(classes.includes('bg-card')).toBe(true);
  });
});

describe('the form controls', () => {
  it('offers a text field with its label', () => {
    // Arrange
    const field = (
      <>
        <Label htmlFor="reason">Reason</Label>
        <Input id="reason" placeholder="Why" />
      </>
    );

    // Act
    const markup = renderToStaticMarkup(field);

    // Assert
    expect({
      label: markup.includes('<label data-slot="label"'),
      text: markup.includes('>Reason</label>'),
      input: markup.includes('data-slot="input"'),
      linked: markup.includes('for="reason"') && markup.includes('id="reason"'),
    }).toEqual({label: true, text: true, input: true, linked: true});
  });
});

describe('a page with nothing to show', () => {
  it('shows the same empty message it showed before the change', () => {
    // Arrange
    const empty = <Empty title="No runs yet">Start one to see it here.</Empty>;

    // Act
    const markup = renderToStaticMarkup(empty);

    // Assert
    expect({
      title: markup.includes('>No runs yet</p>'),
      body: markup.includes('>Start one to see it here.</div>'),
    }).toEqual({title: true, body: true});
  });
});

describe('a button that goes to an address', () => {
  it('is a link, and is not called a button', () => {
    // Arrange
    const link = (
      <ButtonLink variant="outline" href="#/work">
        Open this checkout
      </ButtonLink>
    );

    // Act
    const markup = renderToStaticMarkup(link);

    // Assert
    expect({
      element: markup.slice(0, 3),
      address: markup.includes('href="#/work"'),
      role: markup.includes('role='),
      text: markup.endsWith('>Open this checkout</a>'),
    }).toEqual({element: '<a ', address: true, role: false, text: true});
  });

  it('is drawn as the button of the same variant', () => {
    // Arrange
    const link = (
      <ButtonLink variant="outline" href="#/work">
        Open
      </ButtonLink>
    );
    const button = <Button variant="outline">Open</Button>;

    // Act
    const classes = classesOf(renderToStaticMarkup(link));

    // Assert
    expect(classes).toEqual(classesOf(renderToStaticMarkup(button)));
  });
});

describe('a column heading that sorts', () => {
  function heading(direction: 'ascending' | 'descending' | null): string {
    return renderToStaticMarkup(
      <table>
        <thead>
          <tr>
            <SortHead direction={direction} onSort={() => undefined}>
              Tokens
            </SortHead>
          </tr>
        </thead>
      </table>
    );
  }

  it('says which way the table is sorted by it, or that it is not', () => {
    // Arrange
    const directions = ['ascending', 'descending', null] as const;

    // Act
    const said = directions.map(
      direction => /aria-sort="([a-z]+)"/.exec(heading(direction))?.[1]
    );

    // Assert
    expect(said).toEqual(['ascending', 'descending', 'none']);
  });

  it('holds a button the keyboard can press, named for the column', () => {
    // Arrange
    const markup = heading(null);

    // Act
    const button = /<th[^>]*><button type="button"[^>]*>Tokens</.exec(markup);

    // Assert
    expect(button === null).toBe(false);
  });
});

describe('the control that picks a row', () => {
  it('says whether its row is the chosen one', () => {
    // Arrange
    const rows = [true, false] as const;

    // Act
    const said = rows.map(picked =>
      renderToStaticMarkup(<RowPick picked={picked}>claude</RowPick>)
    );

    // Assert
    expect(
      said.map(markup => /aria-pressed="([a-z]+)"/.exec(markup)?.[1])
    ).toEqual(['true', 'false']);
  });

  it('says nothing about being chosen where a row only opens', () => {
    // Arrange
    const control = <RowPick>Monitor mode for hooks</RowPick>;

    // Act
    const markup = renderToStaticMarkup(control);

    // Assert
    expect({
      button: markup.startsWith('<button type="button"'),
      pressed: markup.includes('aria-pressed'),
    }).toEqual({button: true, pressed: false});
  });
});

describe('the select', () => {
  it('is a button that says the choice made and that it opens a list', () => {
    // Arrange
    const select = (
      <Select
        aria-label="State"
        value="done"
        choices={[
          {value: 'open', label: 'Open'},
          {value: 'done', label: 'Done'},
        ]}
        onChoose={() => undefined}
      />
    );

    // Act
    const markup = renderToStaticMarkup(select);

    // Assert
    expect({
      button: /<button[^>]*role="combobox"/.test(markup),
      opens: markup.includes('aria-haspopup="listbox"'),
      name: markup.includes('aria-label="State"'),
      says: markup.includes('>Done</span>'),
      native: markup.includes('<select'),
    }).toEqual({
      button: true,
      opens: true,
      name: true,
      says: true,
      native: false,
    });
  });
});

describe('an area that scrolls', () => {
  it('lets the keyboard reach the page’s own scrolling area, which holds what is placed in it', () => {
    // Arrange
    const page = <Page>body</Page>;

    // Act
    const markup = renderToStaticMarkup(page);

    // Assert
    expect(
      markup.startsWith(
        '<div tabindex="0" class="relative h-full overflow-y-auto'
      )
    ).toBe(true);
  });

  it('lets the keyboard reach a command too long for its line', () => {
    // Arrange
    const line = <CommandLine text="lilcaddie status" />;

    // Act
    const markup = renderToStaticMarkup(line);

    // Assert
    expect(markup.includes('<code tabindex="0"')).toBe(true);
  });
});
