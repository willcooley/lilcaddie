/**
 * The page's icons, drawn inline: the viewer runs offline and loads nothing.
 * Each takes its colour from the text around it (`currentColor`).
 */
import type {ReactElement} from 'react';

/** The states an icon can show: a workflow's standing, or a phase's. */
export const STATE_ICONS = [
  'running',
  'waiting',
  'stopped',
  'done',
  'idle',
] as const;
export type StateIconName = (typeof STATE_ICONS)[number];

/** A 16px status glyph. `running` turns; the rest are still. */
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

/**
 * looprig's mark: a loop of track with a signal lamp on it, lit green. The
 * project's web page (site/index.html) draws the same mark.
 */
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
      <rect
        x="3"
        y="10"
        width="26"
        height="14"
        rx="7"
        stroke="currentColor"
        strokeWidth="3"
      />
      <circle className="fill-panel" cx="21" cy="10" r="6" />
      <circle className="fill-proceed" cx="21" cy="10" r="3.75" />
    </svg>
  );
}

export function SearchIcon(): ReactElement {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="m10.5 10.5 3.5 3.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A sun or a moon: what pressing the theme button will switch to. */
export function ThemeIcon({dark}: {readonly dark: boolean}): ReactElement {
  return dark ? (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  ) : (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M13.5 9.6A5.8 5.8 0 0 1 6.4 2.5a5.8 5.8 0 1 0 7.1 7.1Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CloseIcon(): ReactElement {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="m4 4 8 8M12 4l-8 8"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** The overview page: a board of widgets. */
export function OverviewIcon(): ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="2.5"
        y="2.5"
        width="5.5"
        height="7"
        rx="1.4"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="10"
        y="2.5"
        width="5.5"
        height="4"
        rx="1.4"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="2.5"
        y="11.5"
        width="5.5"
        height="4"
        rx="1.4"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="10"
        y="8.5"
        width="5.5"
        height="7"
        rx="1.4"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );
}

/** The workflows page: steps joined in a line. */
export function WorkflowsIcon(): ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="1.5"
        y="6.5"
        width="4.5"
        height="5"
        rx="1.3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="12"
        y="2"
        width="4.5"
        height="5"
        rx="1.3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="12"
        y="11"
        width="4.5"
        height="5"
        rx="1.3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        d="M6 9h3m0 0V4.5h3M9 9v4.5h3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The inbox: a tray with something in it. */
export function InboxIcon(): ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.5 10.5 4.6 3.5h8.8l2.1 7v4h-13v-4Z" />
      <path d="M2.5 10.5h4l1 2h3l1-2h4" />
    </svg>
  );
}

/** The runs: a list of rows. */
export function RunsIcon(): ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6.5 4.5h9M6.5 9h9M6.5 13.5h9" />
      <path d="M2.5 4.5h.5M2.5 9h.5M2.5 13.5h.5" />
    </svg>
  );
}

/** Usage: bars of different heights. */
export function UsageIcon(): ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.5 15V9.5M9 15V3M14.5 15V7" />
    </svg>
  );
}

/** Teach: a lower line climbing to meet a level one. */
export function TeachIcon(): ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.5 5h13" strokeDasharray="2 2.5" />
      <path d="M2.5 14.5 7 11l3 1.5 5.5-7" />
    </svg>
  );
}

/** Agents: two of them, and a line each way between. */
export function AgentsIcon(): ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="4" cy="9" r="2.25" />
      <circle cx="14" cy="9" r="2.25" />
      <path d="M7 7.5h4M9.5 6l1.5 1.5M11 10.5H7M8.5 12 7 10.5" />
    </svg>
  );
}

/** Decisions: one path that becomes two. */
export function DecisionsIcon(): ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 9h4.5l3-4.5H15M7.5 9l3 4.5H15" />
      <path d="m13 2.7 2 1.8-2 1.8M13 11.7l2 1.8-2 1.8" />
    </svg>
  );
}

/** Prompts: a line waiting to be typed. */
export function PromptsIcon(): ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m3 5 4 4-4 4M9.5 13.5H15" />
    </svg>
  );
}

/** Activity: a trace over time. */
export function ActivityIcon(): ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M1.5 9.5h3l2-6 4 11 2-5h4" />
    </svg>
  );
}

/** Work: one line that branches into two, each with a stop at its end. */
export function WorkIcon(): ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4.5 3v12" />
      <path d="M4.5 9.5c0-3 4-2 7.5-4" />
      <circle cx="13.5" cy="4.5" r="1.75" />
      <circle cx="4.5" cy="15" r="1.75" />
    </svg>
  );
}

/** Applications: three of them, side by side. */
export function AppsIcon(): ReactElement {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2.5" y="3" width="13" height="3.5" rx="1" />
      <rect x="2.5" y="8" width="13" height="3.5" rx="1" />
      <rect x="2.5" y="13" width="8" height="2.5" rx="1" />
    </svg>
  );
}
