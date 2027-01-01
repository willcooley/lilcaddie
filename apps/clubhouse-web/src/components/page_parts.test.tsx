import axe from 'axe-core';
import {act, useState, type ReactElement, type ReactNode} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {ClubhouseApi} from '../api/clubhouse_api.js';
import {useAsked} from '../hooks/asked.js';
import {CLUBHOUSE} from '../hooks/clubhouse.js';
import {Router} from '../routing/router.js';
import {done, settled} from '../testing/page.js';
import {
  buttonSaying,
  descriptionOf,
  fieldLabelled,
  textOf,
  textsOf,
  typeInto,
} from '../testing/page_parts.js';

import {
  type Asking,
  AskingDialog,
  Done,
  Field,
  NotUpToDate,
  PageFrame,
  Shown,
} from './page_parts.js';

let element: HTMLElement;
let root: Root;

beforeEach(() => {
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

const show = async (part: ReactNode): Promise<void> =>
  done(() => {
    root.render(part);
  });

const press = async (within: ParentNode, label: string): Promise<void> =>
  done(() => {
    buttonSaying(within, label).click();
  });

/** What a project's page asks before it removes a repository, whose name is shown as an identifier. */
const REMOVAL: Asking = {
  title: 'Remove',
  name: 'acme/shop',
  identifier: true,
  sentences: 'will be removed from this project.',
  confirm: 'Remove',
};

/** What the People page asks before it switches an account off, whose owner's name is shown as running text. */
const SWITCHING_OFF: Asking = {
  title: 'Switch off the account of',
  name: 'Ada Example',
  identifier: false,
  sentences: 'will be signed out everywhere.',
  confirm: 'Switch off',
};

describe('the dialog that asks before something is done', () => {
  let answers: boolean[];

  beforeEach(() => {
    answers = [];
  });

  function Host({asked}: {readonly asked: Asking}): ReactElement {
    const [asking, setAsking] = useState<Asking | null>(null);
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setAsking(asked);
          }}
        >
          Ask
        </button>
        <AskingDialog
          asking={asking}
          onAnswer={confirmed => {
            answers.push(confirmed);
            setAsking(null);
          }}
        />
      </>
    );
  }

  /** Every dialog that asks and is open. A dialog is shown over the page, outside it. */
  const open = (): HTMLElement[] => [
    ...document.querySelectorAll<HTMLElement>('[role=alertdialog]'),
  ];

  /** The one dialog that asks. */
  function dialog(): HTMLElement {
    const [found] = open();
    if (found === undefined) throw new Error('No dialog asks.');
    return found;
  }

  /** Waits until no dialog is open: it goes a frame or two after its answer. */
  const goneAway = async (): Promise<void> => {
    await vi.waitFor(async () => {
      await settled();
      expect(open()).toEqual([]);
    });
  };

  async function ask(asked: Asking): Promise<void> {
    await show(<Host asked={asked} />);
    buttonSaying(element, 'Ask').focus();
    await press(element, 'Ask');
  }

  it('opens as one alert dialog named by the words given, the name and a question mark', async () => {
    // Arrange
    const asked = REMOVAL;

    // Act
    await ask(asked);

    // Assert
    const title = document.getElementById(
      dialog().getAttribute('aria-labelledby') ?? ''
    );
    expect(open()).toHaveLength(1);
    expect(textsOf(dialog(), 'h2')).toEqual(['Remove acme/shop?']);
    expect(title).toBe(dialog().querySelector('h2'));
  });

  it('is described by the name and the sentences given after it', async () => {
    // Arrange
    const asked = REMOVAL;

    // Act
    await ask(asked);

    // Assert
    expect(descriptionOf(dialog())).toBe(
      'acme/shop will be removed from this project.'
    );
  });

  it('offers Cancel first, with the focus on it, and then the confirming word given, and nothing else to press', async () => {
    // Arrange
    const asked = SWITCHING_OFF;

    // Act
    await ask(asked);

    // Assert
    expect(textsOf(dialog(), 'button')).toEqual(['Cancel', 'Switch off']);
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(buttonSaying(dialog(), 'Cancel'));
    });
    expect(textsOf(dialog(), 'h2, p')).toEqual([
      'Switch off the account of Ada Example?',
      'Ada Example will be signed out everywhere.',
    ]);
  });

  it('shows the name as an identifier in its title and in its sentences where it is told to', async () => {
    // Arrange
    const asked = REMOVAL;

    // Act
    await ask(asked);

    // Assert
    expect(textsOf(dialog(), '.font-mono')).toEqual(['acme/shop', 'acme/shop']);
  });

  it('shows the name as running text, and nothing as an identifier, where it is told not to', async () => {
    // Arrange
    const asked = SWITCHING_OFF;

    // Act
    await ask(asked);

    // Assert
    expect(textsOf(dialog(), 'h2')).toEqual([
      'Switch off the account of Ada Example?',
    ]);
    expect(textsOf(dialog(), '.font-mono')).toEqual([]);
  });

  it('makes both of its buttons plain buttons, which send no form', async () => {
    // Arrange
    const asked = REMOVAL;

    // Act
    await ask(asked);

    // Assert
    expect(
      [...dialog().querySelectorAll('button')].map(found => [
        textOf(found),
        found.type,
      ])
    ).toEqual([
      ['Cancel', 'button'],
      ['Remove', 'button'],
    ]);
  });

  it.each([
    ['true where the confirming button is pressed', 'Remove', true],
    ['false where Cancel is pressed', 'Cancel', false],
  ])(
    'answers %s, closes, and gives the focus back to what asked',
    async (_kind, label, confirmed) => {
      // Arrange
      await ask(REMOVAL);

      // Act
      await press(dialog(), label);

      // Assert
      expect(answers).toEqual([confirmed]);
      await goneAway();
      await vi.waitFor(() => {
        expect(document.activeElement).toBe(buttonSaying(element, 'Ask'));
      });
    }
  );

  it('answers false where Escape is pressed', async () => {
    // Arrange
    await ask(REMOVAL);

    // Act
    await done(() => {
      buttonSaying(dialog(), 'Cancel').dispatchEvent(
        new KeyboardEvent('keydown', {key: 'Escape', bubbles: true})
      );
    });

    // Assert
    expect(answers).toEqual([false]);
    await goneAway();
  });

  it('answers once where the confirming button is pressed again while the dialog fades out', async () => {
    // Arrange
    const fading = {finished: new Promise(() => undefined)};
    Object.defineProperty(Element.prototype, 'getAnimations', {
      configurable: true,
      writable: true,
      value: () => [fading],
    });
    await ask(REMOVAL);
    await press(dialog(), 'Remove');

    // Act
    await press(dialog(), 'Remove');

    // Assert
    expect(textsOf(dialog(), 'h2')).toEqual(['Remove acme/shop?']);
    expect(answers).toEqual([true]);
  });

  it('passes the accessibility check', async () => {
    // Arrange
    await ask(REMOVAL);

    // Act
    const report = await axe.run(dialog(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    expect(report.violations.map(violation => violation.id)).toEqual([]);
  });
});

describe('the help of a page', () => {
  /** What the Help button says of itself, and what it shows. */
  function help(): object {
    const button = buttonSaying(element, 'Help');
    const shown = document.getElementById(
      button.getAttribute('aria-controls') ?? ''
    );
    if (shown === null) throw new Error('Help names nothing it shows.');
    return {
      expanded: button.getAttribute('aria-expanded'),
      hidden: shown.hidden,
      says: textOf(shown),
    };
  }
  const HIDDEN = {expanded: 'false', hidden: true, says: 'What a run is.'};
  const SHOWN = {expanded: 'true', hidden: false, says: 'What a run is.'};

  it('stays hidden until Help is pressed, and is hidden again when it is pressed again, the focus staying on Help', async () => {
    // Arrange
    await show(
      <PageFrame title="Runs" help={<p>What a run is.</p>}>
        Rows
      </PageFrame>
    );
    const button = buttonSaying(element, 'Help');
    button.focus();
    const before = help();

    // Act
    await press(element, 'Help');

    // Assert
    const pressedOnce = help();
    await press(element, 'Help');
    expect([before, pressedOnce, help()]).toEqual([HIDDEN, SHOWN, HIDDEN]);
    expect(document.activeElement).toBe(button);
  });

  it('is not offered where a page has nothing to explain', async () => {
    // Arrange
    const page = <PageFrame title="Runs">Rows</PageFrame>;

    // Act
    await show(page);

    // Assert
    expect(textsOf(element, 'h1')).toEqual(['Runs']);
    expect(element.querySelectorAll('button')).toHaveLength(0);
  });
});

describe('a field', () => {
  it('is named by its label and described by its hint, and is not marked wrong', async () => {
    // Arrange
    const field = <Field label="Name" hint="As people know it." />;

    // Act
    await show(field);

    // Assert
    const input = fieldLabelled(element, 'Name');
    expect(descriptionOf(input)).toBe('As people know it.');
    expect(input.getAttribute('aria-invalid')).toBeNull();
    expect(textsOf(element, '[role=alert]')).toEqual([]);
  });

  it('is described by nothing where it has neither hint nor refusal', async () => {
    // Arrange
    const field = <Field label="Name" />;

    // Act
    await show(field);

    // Assert
    expect(
      fieldLabelled(element, 'Name').hasAttribute('aria-describedby')
    ).toBe(false);
  });

  it('says why what was typed was refused, before its hint, and is marked wrong', async () => {
    // Arrange
    const field = (
      <Field
        label="Name"
        hint="As people know it."
        refusal="This name is taken."
      />
    );

    // Act
    await show(field);

    // Assert
    const input = fieldLabelled(element, 'Name');
    expect(descriptionOf(input)).toBe('This name is taken. As people know it.');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(textsOf(element, '[role=alert]')).toEqual(['This name is taken.']);
  });

  it('keeps what was typed and the focus where it is then refused', async () => {
    // Arrange
    await show(<Field label="Name" />);
    fieldLabelled(element, 'Name').focus();
    await done(() => {
      typeInto(element, 'Name', 'Shop');
    });

    // Act
    await show(<Field label="Name" refusal="This name is taken." />);

    // Assert
    const input = fieldLabelled(element, 'Name');
    expect(input.value).toBe('Shop');
    expect(document.activeElement).toBe(input);
  });
});

describe('what was done', () => {
  it('is said in a status that was there before it said anything', async () => {
    // Arrange
    await show(<Done>{null}</Done>);
    const status = element.querySelector('[role=status]');
    const before = status?.textContent;

    // Act
    await show(<Done>The repository was added.</Done>);

    // Assert
    expect(before).toBe('');
    expect(element.querySelector('[role=status]')).toBe(status);
    expect(status?.textContent).toBe('The repository was added.');
  });
});

describe('what a page asked for', () => {
  /** Each time it was asked for, which waits until the test answers it. */
  let asked: Array<{
    readonly give: (value: string) => void;
    readonly fail: (error: Error) => void;
  }>;

  beforeEach(() => {
    asked = [];
  });

  function Host(): ReactElement {
    const things = useAsked(
      'things',
      () =>
        new Promise<string>((give, fail) => {
          asked.push({give, fail});
        })
    );
    return (
      <PageFrame title="Things">
        <input aria-label="Search" />
        <Shown asked={things} loading="Loading the things…">
          {value => <blockquote>{value}</blockquote>}
        </Shown>
      </PageFrame>
    );
  }

  const latest = (): (typeof asked)[number] => {
    const found = asked.at(-1);
    if (found === undefined) throw new Error('Nothing was asked for.');
    return found;
  };

  const shown = (): object => ({
    statuses: textsOf(element, '[role=status]'),
    alerts: textsOf(element, '[role=alert]'),
    buttons: textsOf(element, 'button'),
    came: textsOf(element, 'blockquote'),
  });

  const LOADING = {
    statuses: ['Loading the things…'],
    alerts: [],
    buttons: [],
    came: [],
  };
  const FAILED = {
    statuses: [],
    alerts: ['The server did not answer.'],
    buttons: ['Try again'],
    came: [],
  };
  const CAME = {statuses: [], alerts: [], buttons: [], came: ['Two things']};

  async function failOnce(): Promise<void> {
    await show(<Host />);
    latest().fail(new Error('The server did not answer.'));
    await settled();
    buttonSaying(element, 'Try again').focus();
  }

  it('is said to be on its way, as a status, until it comes', async () => {
    // Arrange
    await show(<Host />);
    const meanwhile = shown();

    // Act
    latest().give('Two things');

    // Assert
    await settled();
    expect(meanwhile).toEqual(LOADING);
    expect(shown()).toEqual(CAME);
    expect(document.activeElement).toBe(document.body);
  });

  it('is asked for again on "Try again", and the focus goes to the page’s heading once it comes', async () => {
    // Arrange
    await failOnce();
    const afterFailing = shown();

    // Act
    await press(element, 'Try again');

    // Assert
    const meanwhile = shown();
    latest().give('Two things');
    await settled();
    expect([afterFailing, meanwhile, shown()]).toEqual([FAILED, LOADING, CAME]);
    expect(asked).toHaveLength(2);
    expect(document.activeElement).toBe(element.querySelector('h1'));
  });

  it('leaves the focus with somebody who went on to a field before it came', async () => {
    // Arrange
    await failOnce();
    await press(element, 'Try again');
    const field = element.querySelector('input');
    field?.focus();

    // Act
    latest().give('Two things');

    // Assert
    await settled();
    expect(shown()).toEqual(CAME);
    expect(document.activeElement).toBe(field);
  });

  it('offers to try again once more where it fails again', async () => {
    // Arrange
    await failOnce();
    await press(element, 'Try again');

    // Act
    latest().fail(new Error('The server did not answer.'));

    // Assert
    await settled();
    expect(shown()).toEqual(FAILED);
    expect(document.activeElement).toBe(buttonSaying(element, 'Try again'));
  });
});

describe('a page that could not be brought up to date', () => {
  const at = (since: number | null, api: ClubhouseApi): ReactElement => (
    <CLUBHOUSE value={{api, router: new Router(() => true)}}>
      <NotUpToDate since={since} />
    </CLUBHOUSE>
  );

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is said in a status that was there before it said anything, with since when by the server’s time', async () => {
    // Arrange
    vi.stubEnv('TZ', 'UTC');
    const api = new ClubhouseApi(() => undefined);
    api.clock.hear('Sun, 01 Mar 2026 11:00:00 GMT');
    await show(at(null, api));
    const status = element.querySelector('[role=status]');
    const before = status?.textContent;

    // Act
    await show(at(performance.now(), api));

    // Assert
    expect(before).toBe('');
    expect(element.querySelector('[role=status]')).toBe(status);
    expect(status === null ? '' : textOf(status)).toMatch(
      /^This page could not be brought up to date\. It shows how things stood at 1 Mar 2026, 11:00/
    );
  });

  it('is said without the time where the server never told it', async () => {
    // Arrange
    const api = new ClubhouseApi(() => undefined);

    // Act
    await show(at(performance.now(), api));

    // Assert
    expect(textOf(element)).toBe(
      'This page could not be brought up to date. It shows how things stood before, and goes on trying.'
    );
  });
});
