import {act, type ReactElement} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {PageFault} from './page_fault.js';

function Broken(): ReactElement {
  throw new Error('The run has no phases.');
}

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
  vi.restoreAllMocks();
});

describe('a page whose drawing fails', () => {
  it('gives way to words that say so and what to do, and the error is written to the console', () => {
    // Arrange
    const written = vi.spyOn(console, 'error').mockReturnValue(undefined);

    // Act
    act(() => {
      root.render(
        <PageFault>
          <Broken />
        </PageFault>
      );
    });

    // Assert
    expect(element.querySelector('h1')?.textContent).toBe(
      'This page could not be shown'
    );
    expect(element.querySelector('[role=alert]')?.textContent).toContain(
      'Load the page again, or go to another one.'
    );
    expect(element.querySelector('button')?.textContent).toBe(
      'Load the page again'
    );
    expect(
      written.mock.calls
        .flat()
        .some(
          said => said instanceof Error && said.message.includes('no phases')
        )
    ).toBe(true);
  });

  it('is left alone where nothing fails', () => {
    // Act
    act(() => {
      root.render(<PageFault>As it is</PageFault>);
    });

    // Assert
    expect(element.textContent).toBe('As it is');
  });
});
