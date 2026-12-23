/** The icons that say how work stands, and the product's mark. */
import type {ReactElement} from 'react';

export const STATE_ICONS = [
  'running',
  'waiting',
  'stopped',
  'done',
  'idle',
] as const;

export type StateIconName = (typeof STATE_ICONS)[number];

export function StateIcon({
  name,
}: {
  readonly name: StateIconName;
}): ReactElement {
  const common = {
    width: 16,
    height: 16,
    viewBox: '0 0 16 16',
    'aria-hidden': true,
    className:
      name === 'running'
        ? 'block shrink-0 animate-spin [animation-duration:1.1s]'
        : 'block shrink-0',
  } as const;
  switch (name) {
    case 'running':
      return (
        <svg {...common} fill="none">
          <circle
            cx="8"
            cy="8"
            r="6"
            stroke="currentColor"
            strokeOpacity=".25"
            strokeWidth="2"
          />
          <path
            d="M8 2a6 6 0 0 1 6 6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'waiting':
      return (
        <svg {...common} fill="currentColor">
          <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1ZM6 5h1.5v6H6V5Zm2.5 0H10v6H8.5V5Z" />
        </svg>
      );
    case 'stopped':
      return (
        <svg {...common} fill="currentColor">
          <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm2.8 8.75-1.05 1.05L8 9.05 6.25 10.8 5.2 9.75 6.95 8 5.2 6.25 6.25 5.2 8 6.95 9.75 5.2l1.05 1.05L9.05 8l1.75 1.75Z" />
        </svg>
      );
    case 'done':
      return (
        <svg {...common} fill="currentColor">
          <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm3.6 5.1-4.2 4.6a.75.75 0 0 1-1.1 0L4.4 8.6l1.1-1 1.35 1.45L10.5 5.1l1.1 1Z" />
        </svg>
      );
    case 'idle':
      return (
        <svg {...common} fill="none">
          <circle
            cx="8"
            cy="8"
            r="6"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeDasharray="2.4 2.4"
          />
        </svg>
      );
  }
}

export function Logo(): ReactElement {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M16 17c-2.3-3.7-4.6-5.5-7.4-5.5a5.5 5.5 0 0 0 0 11c2.8 0 5.1-1.8 7.4-5.5s4.6-5.5 7.4-5.5a5.5 5.5 0 0 1 0 11c-2.8 0-5.1-1.8-7.4-5.5z"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        className="fill-proceed"
        d="M25.5 3.5a3 3 0 1 0 0 6 3 3 0 1 0 0-6z"
      />
    </svg>
  );
}
