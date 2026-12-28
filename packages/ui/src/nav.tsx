/**
 * The links between an application's areas: rows down the side on a wide
 * screen, and a bar along the bottom on a narrow one.
 */
import type {ReactElement} from 'react';

import {cx} from './cx.js';
import type {IconComponent} from './icon.js';

export const SIDE_ROW =
  'group flex min-h-8 w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm outline-ring transition-colors duration-100 focus-visible:outline-2 focus-visible:-outline-offset-2';

export function SideLink(link: {
  readonly href: string;
  readonly name: string;
  readonly holds: string;
  readonly icon: IconComponent;
  readonly on: boolean;
  readonly count?: number;
  readonly keys?: string;
}): ReactElement {
  const {href, name, holds, on, count, keys} = link;
  return (
    <a
      href={href}
      title={holds}
      aria-current={on ? 'page' : undefined}
      className={cx(
        SIDE_ROW,
        'font-medium',
        on
          ? 'bg-card text-foreground shadow-xs ring-1 ring-border'
          : 'text-secondary-foreground hover:bg-secondary hover:text-foreground'
      )}
    >
      <link.icon
        aria-hidden
        className={cx(
          'size-4 shrink-0',
          on ? 'text-primary' : 'text-icon group-hover:text-muted-foreground'
        )}
      />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {count !== undefined && count > 0 ? (
        <span
          aria-label={`${count} waiting on you`}
          className="min-w-5 rounded-full bg-caution px-1.5 text-center text-xs leading-5 font-semibold text-on-accent"
        >
          {count}
        </span>
      ) : (
        keys !== undefined && (
          <kbd className="hidden font-mono text-xs text-muted-foreground group-hover:inline">
            {keys}
          </kbd>
        )
      )}
    </a>
  );
}

export const BOTTOM_ITEM =
  'relative flex min-w-0 flex-1 flex-col items-center gap-1 px-1 pt-2 pb-2.5 text-[0.6875rem] leading-none font-medium outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2';

export function BottomLink(link: {
  readonly href: string;
  readonly name: string;
  readonly icon: IconComponent;
  readonly on: boolean;
  readonly count?: number;
}): ReactElement {
  const {href, name, on, count} = link;
  return (
    <a
      href={href}
      aria-current={on ? 'page' : undefined}
      className={cx(
        BOTTOM_ITEM,
        on ? 'text-foreground' : 'text-muted-foreground'
      )}
    >
      <span className="relative">
        <link.icon
          aria-hidden
          className={cx('size-5', on ? 'text-primary' : 'text-icon')}
        />
        {count !== undefined && count > 0 && (
          <span
            aria-label={`${count} waiting on you`}
            className="absolute -top-1.5 -right-2.5 min-w-4 rounded-full bg-caution px-1 text-center text-[0.6875rem] leading-4 font-bold text-on-accent"
          >
            {count}
          </span>
        )}
      </span>
      <span className="max-w-full truncate">{name}</span>
    </a>
  );
}
