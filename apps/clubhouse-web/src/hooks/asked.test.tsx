import {act, type ReactElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {Shown} from '../components/page_parts.js';
import {done} from '../testing/page.js';
import {buttonSaying} from '../testing/page_parts.js';
import {timePasses, timeStands} from '../testing/time.js';

import {type Asked, useAsked} from './asked.js';
import {pageHeading} from './heading_focus.js';

/** An answer the test gives when it likes. */
interface Asking {
  readonly key: string;
  readonly answer: (value: string) => void;
  readonly fail: (error: unknown) => void;
}

/** Everything asked for, in order. */
let askings: Asking[];
let asked: Asked<string>;
let element: HTMLElement;
let root: Root;

function Probe({name}: {readonly name: string | null}): ReactElement {
  asked = useAsked(name, () => {
    const key = name ?? 'nothing';
    return new Promise<string>((resolve, reject) => {
      askings.push({key, answer: resolve, fail: reject});
    });
  });
  return (
    <>
      <h1>A page</h1>
      <input aria-label="Another field" />
      <Shown asked={asked} loading="Loading it…">
        {value => <p>{value}</p>}
      </Shown>
    </>
  );
}

const show = (name: string | null): Promise<void> =>
  done(() => {
    root.render(<Probe name={name} />);
  });

function asking(at: number): Asking {
  const found = askings[at];
  if (found === undefined) {
    throw new Error(`Only ${askings.length} were asked for.`);
  }
  return found;
}

const answered = (at: number, value: string): Promise<void> =>
  done(() => {
    asking(at).answer(value);
  });

const failed = (at: number, error: unknown): Promise<void> =>
  done(() => {
    asking(at).fail(error);
  });

const keysAsked = (): string[] => askings.map(({key}) => key);

/** What the page is told of what it asked for. */
const told = (): Pick<Asked<string>, 'error' | 'loading' | 'value'> => {
  const {error, loading, value} = asked;
  return {error, loading, value};
};

const LOADING = {error: undefined, loading: true, value: undefined};
const holding = (value: string): ReturnType<typeof told> => ({
  error: undefined,
  loading: false,
  value,
});

const unmount = (): void => {
  act(() => {
    root.unmount();
  });
};

beforeEach(() => {
  askings = [];
  element = document.createElement('div');
  document.body.append(element);
  root = createRoot(element);
});

afterEach(() => {
  unmount();
  element.remove();
});

describe('useAsked', () => {
  it('asks once as the page is shown, says it is loading, then gives what came', async () => {
    // Arrange
    await show('a');
    const before = told();

    // Act
    await answered(0, 'the first');

    // Assert
    expect(before).toEqual(LOADING);
    expect(told()).toEqual(holding('the first'));
    expect(keysAsked()).toEqual(['a']);
  });

  it('asks no more where the page is drawn again with the same key', async () => {
    // Arrange
    await show('a');

    // Act
    await show('a');

    // Assert
    expect(keysAsked()).toEqual(['a']);
  });

  it.each([
    ['an error as it is', new Error('Out of reach.')],
    ['anything else as an error that says it', 'Out of reach.'],
  ])('gives why it did not come, %s', async (_kind, thrown) => {
    // Arrange
    await show('a');

    // Act
    await failed(0, thrown);

    // Assert
    expect(asked.error).toBeInstanceOf(Error);
    expect(asked.error?.message).toBe('Out of reach.');
    expect([asked.loading, asked.value]).toEqual([false, undefined]);
  });

  it('asks for nothing where the key is null, not when told to ask again either', async () => {
    // Arrange
    await show(null);
    const answers: boolean[] = [];

    // Act
    await done(() => {
      answers.push(asked.again());
      asked.anew();
    });

    // Assert
    expect(answers).toEqual([false]);
    expect(told()).toEqual({...LOADING, loading: false});
    expect(keysAsked()).toEqual([]);
  });
});

describe('useAsked, given another key', () => {
  it('shows nothing of the key before while it loads', async () => {
    // Arrange
    await show('a');
    await answered(0, 'of a');

    // Act
    await show('b');

    // Assert
    expect(keysAsked()).toEqual(['a', 'b']);
    expect(told()).toEqual(LOADING);
  });

  it.each([
    ['before', [0, 1]],
    ['after', [1, 0]],
  ])(
    'shows only what came for the last key, where the answer to the key before comes %s it',
    async (_when, order) => {
      // Arrange
      await show('a');
      await show('b');

      // Act
      for (const at of order) await answered(at, `of ${asking(at).key}`);

      // Assert
      expect(told()).toEqual(holding('of b'));
    }
  );

  it('drops a failure of the key before', async () => {
    // Arrange
    await show('a');
    await show('b');

    // Act
    await failed(0, new Error('Too late.'));

    // Assert
    expect(told()).toEqual(LOADING);
  });

  it('asks again for a key it goes back to', async () => {
    // Arrange
    await show('a');
    await answered(0, 'of a');
    await show('b');

    // Act
    await show('a');

    // Assert
    expect(keysAsked()).toEqual(['a', 'b', 'a']);
    expect(told()).toEqual(LOADING);
  });

  it('holds nothing once the key is null, and drops what was on its way', async () => {
    // Arrange
    await show('a');
    await show(null);

    // Act
    await answered(0, 'of a');

    // Assert
    expect(told()).toEqual({...LOADING, loading: false});
  });

  it('asks for the key it has now where what was done on the key before asks anew only then', async () => {
    // Arrange
    await show('a');
    await answered(0, 'of a');
    const {anew} = asked;
    await show('b');

    // Act
    await done(anew);

    // Assert
    await answered(2, 'of b, anew');
    expect(keysAsked()).toEqual(['a', 'b', 'b']);
    expect(told()).toEqual(holding('of b, anew'));
  });
});

describe('useAsked, told to ask again', () => {
  it('keeps what came until the next answer takes its place', async () => {
    // Arrange
    await show('a');
    await answered(0, 'the first');
    const answers: boolean[] = [];
    await done(() => {
      answers.push(asked.again());
    });
    const meanwhile = told();

    // Act
    await answered(1, 'the second');

    // Assert
    expect(answers).toEqual([true]);
    expect(meanwhile).toEqual({...holding('the first'), loading: true});
    expect(told()).toEqual(holding('the second'));
  });

  it('gives no time at which something came where nothing did', async () => {
    // Arrange
    await show('a');

    // Act
    await failed(0, new Error('Out of reach.'));

    // Assert
    expect(asked.cameAt).toBeNull();
  });

  it('takes a failure away while it asks', async () => {
    // Arrange
    await show('a');
    await failed(0, new Error('Out of reach.'));

    // Act
    await done(() => {
      asked.again();
    });

    // Assert
    expect(told()).toEqual(LOADING);
  });

  it('does not ask while an answer is on its way, however often it is told to at once', async () => {
    // Arrange
    await show('a');
    const answers = [asked.again()];
    await answered(0, 'the first');

    // Act
    await done(() => {
      answers.push(asked.again(), asked.again());
    });

    // Assert
    expect(answers).toEqual([false, true, false]);
    expect(keysAsked()).toEqual(['a', 'a']);
  });
});

describe('useAsked, told to ask anew', () => {
  it.each([
    ['before', [0, 1]],
    ['after', [1, 0]],
  ])(
    'asks even while an answer is on its way, and drops that one where it comes %s the new one',
    async (_when, order) => {
      // Arrange
      await show('a');
      await done(() => {
        asked.anew();
      });

      // Act
      for (const at of order) await answered(at, `answer ${at}`);

      // Assert
      expect(keysAsked()).toEqual(['a', 'a']);
      expect(told()).toEqual(holding('answer 1'));
    }
  );

  it('still says it is loading once the answer it dropped has come', async () => {
    // Arrange
    await show('a');
    await done(() => {
      asked.anew();
    });

    // Act
    await answered(0, 'from before the change');

    // Assert
    expect(told()).toEqual(LOADING);
    expect(asked.again()).toBe(false);
  });

  it('keeps what came until the new answer takes its place', async () => {
    // Arrange
    await show('a');
    await answered(0, 'the first');

    // Act
    await done(() => {
      asked.anew();
    });

    // Assert
    expect(told()).toEqual({...holding('the first'), loading: true});
  });

  it('asks for nothing once the page is gone', async () => {
    // Arrange
    await show('a');
    await answered(0, 'the first');
    unmount();
    const {anew} = asked;

    // Act
    anew();

    // Assert
    expect(keysAsked()).toEqual(['a']);
    root = createRoot(element);
  });
});

describe('useAsked, told of a change', () => {
  it('changes what came without asking', async () => {
    // Arrange
    await show('a');
    await answered(0, 'the first');

    // Act
    await done(() => {
      asked.change(value => `${value}, changed`);
    });

    // Assert
    expect(told()).toEqual(holding('the first, changed'));
    expect(keysAsked()).toEqual(['a']);
  });

  it('changes nothing where nothing came yet', async () => {
    // Arrange
    await show('a');

    // Act
    await done(() => {
      asked.change(value => `${value}, changed`);
    });

    // Assert
    expect(told()).toEqual(LOADING);
  });
});

describe('Try again', () => {
  const tryAgain = (): Promise<void> =>
    done(() => {
      const button = buttonSaying(element, 'Try again');
      button.focus();
      button.click();
    });

  it('gives the focus to the page’s heading once what it asked for has come', async () => {
    // Arrange
    await show('a');
    await failed(0, new Error('Out of reach.'));
    await tryAgain();

    // Act
    await answered(1, 'the second');

    // Assert
    expect(document.activeElement).toBe(pageHeading());
  });

  it('leaves somebody who went on to another field there', async () => {
    // Arrange
    await show('a');
    await failed(0, new Error('Out of reach.'));
    await tryAgain();
    const field = element.querySelector('input');
    field?.focus();

    // Act
    await answered(1, 'the second');

    // Assert
    expect(field).not.toBeNull();
    expect(document.activeElement).toBe(field);
  });

  it('gets the focus back where it fails again, and no later load moves the focus to the heading', async () => {
    // Arrange
    await show('a');
    await failed(0, new Error('Out of reach.'));
    await tryAgain();
    await failed(1, new Error('Out of reach.'));
    const onceFailed = document.activeElement;
    const button = buttonSaying(element, 'Try again');

    // Act
    await done(() => {
      asked.anew();
    });

    // Assert
    await answered(2, 'the third');
    expect(onceFailed).toBe(button);
    expect(document.activeElement).toBe(document.body);
  });
});

describe('refresh, by which a page asks again for itself', () => {
  const refreshed = (mayShow: () => boolean = () => true): Promise<void> =>
    done(() => {
      asked.refresh(mayShow);
    });

  it('keeps what is shown, and is not said to be loading, until the answer takes its place', async () => {
    // Arrange
    await show('a');
    await answered(0, 'the first');
    await refreshed();
    const meanwhile = told();

    // Act
    await answered(1, 'the second');

    // Assert
    expect(meanwhile).toEqual(holding('the first'));
    expect(told()).toEqual(holding('the second'));
    expect(asked.behindSince).toBeNull();
  });

  it('keeps what is shown where no answer comes, and gives when that came', async () => {
    // Arrange
    timeStands();
    const openedAt = performance.now();
    await show('a');
    await answered(0, 'the first');
    await timePasses(30_000);
    await refreshed();

    // Act
    await failed(1, new Error('Out of reach.'));

    // Assert
    expect(told()).toEqual(holding('the first'));
    expect(asked.behindSince).toBe(openedAt);
  });

  it('is up to date again once an answer comes after one that did not', async () => {
    // Arrange
    await show('a');
    await answered(0, 'the first');
    await refreshed();
    await failed(1, new Error('Out of reach.'));
    await refreshed();

    // Act
    await answered(2, 'the third');

    // Assert
    expect(told()).toEqual(holding('the third'));
    expect(asked.behindSince).toBeNull();
  });

  it('asks nothing while an answer is on its way', async () => {
    // Arrange
    await show('a');
    await answered(0, 'the first');
    await refreshed();

    // Act
    await refreshed();

    // Assert
    expect(keysAsked()).toEqual(['a', 'a']);
  });

  it('asks nothing where what was asked for did not come', async () => {
    // Arrange
    await show('a');
    await failed(0, new Error('Out of reach.'));

    // Act
    await refreshed();

    // Assert
    expect(keysAsked()).toEqual(['a']);
  });

  it('drops the answer where it may not be shown by then', async () => {
    // Arrange
    let mayShow = true;
    await show('a');
    await answered(0, 'the first');
    await refreshed(() => mayShow);
    mayShow = false;

    // Act
    await answered(1, 'the second');

    // Assert
    expect(told()).toEqual(holding('the first'));
  });

  it('drops the answer where what is shown was changed meanwhile, being from before the change', async () => {
    // Arrange
    await show('a');
    await answered(0, 'the first');
    await refreshed();
    await done(() => {
      asked.change(() => 'changed here');
    });

    // Act
    await answered(1, 'the second');

    // Assert
    expect(told()).toEqual(holding('changed here'));
  });
});
