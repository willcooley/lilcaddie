import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it} from 'vitest';

import {Empty} from '../kit.js';
import {
  BADGE_VARIANTS,
  BUTTON_SIZES,
  BUTTON_VARIANTS,
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  Input,
  Label,
  NativeSelect,
  NativeSelectOption,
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

  it('offers a list of choices drawn by the browser', () => {
    // Arrange
    const select = (
      <NativeSelect aria-label="Scope" defaultValue="all">
        <NativeSelectOption value="all">Everything</NativeSelectOption>
        <NativeSelectOption value="one">This run</NativeSelectOption>
      </NativeSelect>
    );

    // Act
    const markup = renderToStaticMarkup(select);

    // Assert
    expect({
      select: markup.includes('<select data-slot="native-select"'),
      named: markup.includes('aria-label="Scope"'),
      choices: [...markup.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map(
        match => match[1]
      ),
    }).toEqual({
      select: true,
      named: true,
      choices: ['Everything', 'This run'],
    });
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
