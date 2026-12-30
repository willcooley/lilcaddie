import {act, useState, type ReactElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {done, settled} from '../testing/page.js';
import {buttonSaying, textOf, textsOf} from '../testing/page_parts.js';

import {ShowMore, useMore} from './show_more.js';

const OTHER_PROBLEM =
  'The server could not do this. Try again, and tell whoever runs it if it keeps happening.';

/** One time the page asked for more rows, which waits until the test answers it. */
interface Asked {
  readonly list: string;
  readonly give: (rows: readonly string[]) => void;
  readonly fail: () => void;
}

let element: HTMLElement;
let root: Root;
let asked: Asked[];

beforeEach(() => {
  asked = [];
  element = document.createElement('div');
  document.body.append(element);
  root = createRoot(element);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  element.remove();
});

function Rows({
  list,
  next,
}: {
  readonly list: string;
  readonly next: string | null;
}): ReactElement {
  const [rows, setRows] = useState<readonly string[]>([]);
  const more = useMore(
    list,
    () =>
      new Promise<readonly string[]>((give, fail) => {
        asked.push({
          list,
          give,
          fail: () => {
            fail(new Error('down'));
          },
        });
      }),
    added => {
      setRows(before => [...before, ...added]);
    }
  );
  return (
    <>
      <ul>
        {rows.map(row => (
          <li key={row}>{row}</li>
        ))}
      </ul>
      <ShowMore things="runs" next={next} more={more} />
    </>
  );
}

const show = async (list: string, next: string | null): Promise<void> =>
  done(() => {
    root.render(<Rows list={list} next={next} />);
  });

const press = async (label: string): Promise<void> =>
  done(() => {
    buttonSaying(element, label).click();
  });

function onlyButton(): HTMLButtonElement {
  const [found, ...others] = element.querySelectorAll('button');
  if (found === undefined || others.length > 0) {
    throw new Error('Not one button is shown.');
  }
  return found;
}

function askedAt(at: number): Asked {
  const found = asked[at];
  if (found === undefined) throw new Error(`Nothing was asked at ${at}.`);
  return found;
}

/** What the page shows: the rows added, what its button says and whether it turns clicks away, and what failed. */
const shown = (): object => ({
  rows: textsOf(element, 'li'),
  button: textOf(onlyButton()),
  refuses: onlyButton().getAttribute('aria-disabled') === 'true',
  alerts: textsOf(element, '[role=alert]'),
});

const OFFERS = {
  rows: [],
  button: 'Show more runs',
  refuses: false,
  alerts: [],
};
const LOADS = {rows: [], button: 'Loading…', refuses: true, alerts: []};

describe('the rows a page adds one page at a time', () => {
  it('asks once where the button is pressed again while loading', async () => {
    // Arrange
    await show('a', 'p2');
    const button = onlyButton();

    // Act
    await done(() => {
      button.click();
      button.click();
    });

    // Assert
    expect(asked).toHaveLength(1);
    askedAt(0).give(['a1']);
    await settled();
    expect(shown()).toEqual({...OFFERS, rows: ['a1']});
  });

  it('says why no more rows came, and still offers them', async () => {
    // Arrange
    await show('a', 'p2');
    await press('Show more runs');

    // Act
    askedAt(0).fail();

    // Assert
    await settled();
    expect(shown()).toEqual({...OFFERS, alerts: [OTHER_PROBLEM]});
  });

  it('drops the failure once a later page comes', async () => {
    // Arrange
    await show('a', 'p2');
    await press('Show more runs');
    askedAt(0).fail();
    await settled();
    await press('Show more runs');
    const whileLoading = shown();

    // Act
    askedAt(1).give(['a1']);

    // Assert
    await settled();
    expect(whileLoading).toEqual(LOADS);
    expect(shown()).toEqual({...OFFERS, rows: ['a1']});
  });

  it('adds nothing, and says no failure, once its rows are no longer the ones shown', async () => {
    // Arrange
    await show('a', 'p2');
    await press('Show more runs');
    await show('b', 'p2');
    const atFirst = shown();

    // Act
    askedAt(0).give(['a1']);

    // Assert
    await settled();
    expect(atFirst).toEqual(OFFERS);
    expect(shown()).toEqual(OFFERS);
  });

  it('keeps the rows now shown loading where loading those before ends late', async () => {
    // Arrange
    await show('a', 'p2');
    await press('Show more runs');
    await show('b', 'p2');
    await press('Show more runs');

    // Act
    askedAt(0).fail();

    // Assert
    await settled();
    expect(asked.map(({list}) => list)).toEqual(['a', 'b']);
    expect(shown()).toEqual(LOADS);
    askedAt(1).give(['b1']);
    await settled();
    expect(shown()).toEqual({...OFFERS, rows: ['b1']});
  });

  it('adds nothing asked for on an earlier visit to the same rows, and offers them anew', async () => {
    // Arrange
    await show('a', 'p2');
    await press('Show more runs');
    await show('b', 'p2');
    await show('a', 'p2');
    const onReturn = shown();

    // Act
    askedAt(0).give(['a1']);

    // Assert
    await settled();
    expect(onReturn).toEqual(OFFERS);
    expect(shown()).toEqual(OFFERS);
  });

  it('forgets a failure once other rows were shown', async () => {
    // Arrange
    await show('a', 'p2');
    await press('Show more runs');
    askedAt(0).fail();
    await settled();
    await show('b', 'p2');

    // Act
    await show('a', 'p2');

    // Assert
    expect(shown()).toEqual(OFFERS);
  });
});

describe('the button that asks for more rows', () => {
  it('is not shown where there never was a further page', async () => {
    // Arrange
    const next = null;

    // Act
    await show('a', next);

    // Assert
    expect(element.querySelectorAll('button')).toHaveLength(0);
  });

  it('is marked as turning clicks away, and stays in the tab order, once all rows are shown', async () => {
    // Arrange
    await show('a', 'p2');
    await press('Show more runs');
    askedAt(0).give(['a1']);
    await settled();

    // Act
    await show('a', null);

    // Assert
    const button = onlyButton();
    expect(textOf(button)).toBe('All runs are shown');
    expect(button.disabled).toBe(false);
    expect(button.tabIndex).toBe(0);
    expect(button.getAttribute('aria-disabled')).toBe('true');
  });

  it('is marked as turning clicks away, and stays in the tab order, while a page is loading', async () => {
    // Arrange
    await show('a', 'p2');

    // Act
    await press('Show more runs');

    // Assert
    const button = onlyButton();
    expect(textOf(button)).toBe('Loading…');
    expect(button.disabled).toBe(false);
    expect(button.tabIndex).toBe(0);
    expect(button.getAttribute('aria-disabled')).toBe('true');
  });
});
