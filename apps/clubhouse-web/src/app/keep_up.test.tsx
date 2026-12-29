import {act, type ReactElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {done} from '../testing/page.js';
import {pageIs, timePasses, timeStands} from '../testing/time.js';

import {useAsked} from './asked.js';
import {useKeepUp} from './keep_up.js';

/** How the test answers each asking, in order. */
let answers: Array<{
  readonly give: (value: string) => void;
  readonly fail: (error: Error) => void;
}>;
let element: HTMLElement;
let root: Root;

function Probe({held}: {readonly held: boolean}): ReactElement {
  const asked = useAsked(
    'things',
    () =>
      new Promise<string>((give, fail) => {
        answers.push({give, fail});
      })
  );
  useKeepUp(asked, held);
  return <p>{asked.value}</p>;
}

const show = (held = false): Promise<void> =>
  done(() => {
    root.render(<Probe held={held} />);
  });

const answered = (at: number, value: string): Promise<void> =>
  done(() => {
    answers[at]?.give(value);
  });

/** Shows what came as the page was opened. */
async function open(): Promise<void> {
  await show();
  await answered(0, 'the first');
}

beforeEach(() => {
  timeStands();
  answers = [];
  element = document.createElement('div');
  document.body.append(element);
  root = createRoot(element);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  element.remove();
  vi.restoreAllMocks();
});

describe('a page that keeps up', () => {
  it('asks nothing by itself just before 30 seconds have passed since it last asked', async () => {
    // Arrange
    await open();

    // Act
    await timePasses(29_999);

    // Assert
    expect(answers).toHaveLength(1);
  });

  it('asks again at 30 seconds, and shows what then comes', async () => {
    // Arrange
    await open();

    // Act
    await timePasses(30_000);

    // Assert
    expect(answers).toHaveLength(2);
    await answered(1, 'the second');
    expect(element.textContent).toBe('the second');
  });

  it('asks every 30 seconds, also after an answer that did not come', async () => {
    // Arrange
    await open();
    await timePasses(30_000);
    await done(() => {
      answers[1]?.fail(new Error('Out of reach.'));
    });

    // Act
    await timePasses(30_000);

    // Assert
    expect(answers).toHaveLength(3);
    expect(element.textContent).toBe('the first');
  });

  it('asks for nothing while it is hidden', async () => {
    // Arrange
    await open();
    await pageIs('hidden');

    // Act
    await timePasses(600_000);

    // Assert
    expect(answers).toHaveLength(1);
  });

  it('asks at once as it is shown again, where 30 seconds have passed', async () => {
    // Arrange
    await open();
    await pageIs('hidden');
    await timePasses(30_000);

    // Act
    await pageIs('visible');

    // Assert
    expect(answers).toHaveLength(2);
  });

  it('waits out the 30 seconds as it is shown again before they have passed', async () => {
    // Arrange
    await open();
    await pageIs('hidden');
    await timePasses(29_999);
    await pageIs('visible');
    const asShown = answers.length;

    // Act
    await timePasses(1);

    // Assert
    expect(asShown).toBe(1);
    expect(answers).toHaveLength(2);
  });

  it('asks for nothing while a person holds it, and at once when let go', async () => {
    // Arrange
    await open();
    await show(true);
    await timePasses(60_000);
    const whileHeld = answers.length;

    // Act
    await show(false);

    // Assert
    expect(whileHeld).toBe(1);
    expect(answers).toHaveLength(2);
  });

  it('drops an answer that comes while a person holds it', async () => {
    // Arrange
    await open();
    await timePasses(30_000);
    await show(true);

    // Act
    await answered(1, 'the second');

    // Assert
    expect(element.textContent).toBe('the first');
  });

  it('asks for nothing once it is gone', async () => {
    // Arrange
    await open();
    await done(() => {
      root.render(null);
    });

    // Act
    await timePasses(60_000);

    // Assert
    expect(answers).toHaveLength(1);
  });
});
