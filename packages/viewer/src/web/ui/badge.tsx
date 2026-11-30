/**
 * Badges: a short label on a tinted background, alone, after a dot, or
 * beside an icon.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `components/base/badges/badges.tsx` and `badge-types.ts`.
 */
import type {ReactElement, ReactNode} from 'react';

import {cx} from './cx.js';
import {renderIcon, type IconComponent} from './icon.js';

export const BADGE_COLORS = [
  'gray',
  'brand',
  'error',
  'warning',
  'success',
] as const;
export type BadgeColor = (typeof BADGE_COLORS)[number];

export const BADGE_TYPES = [
  'pill-color',
  'badge-color',
  'badge-modern',
] as const;
export type BadgeType = (typeof BADGE_TYPES)[number];

export const BADGE_SIZES = ['sm', 'md', 'lg'] as const;
export type BadgeSize = (typeof BADGE_SIZES)[number];

const FILLED: Readonly<
  Record<BadgeColor, {readonly root: string; readonly addon: string}>
> = {
  gray: {
    root: 'bg-utility-gray-50 text-utility-gray-700 ring-utility-gray-200',
    addon: 'text-utility-gray-500',
  },
  brand: {
    root: 'bg-utility-brand-50 text-utility-brand-700 ring-utility-brand-200',
    addon: 'text-utility-brand-500',
  },
  error: {
    root: 'bg-utility-error-50 text-utility-error-700 ring-utility-error-200',
    addon: 'text-utility-error-500',
  },
  warning: {
    root: 'bg-utility-warning-50 text-utility-warning-700 ring-utility-warning-200',
    addon: 'text-utility-warning-500',
  },
  success: {
    root: 'bg-utility-success-50 text-utility-success-700 ring-utility-success-200',
    addon: 'text-utility-success-500',
  },
};

const COMMON: Readonly<Record<BadgeType, string>> = {
  'pill-color':
    'size-max flex items-center whitespace-nowrap rounded-full ring-1 ring-inset',
  'badge-color':
    'size-max flex items-center whitespace-nowrap rounded-md ring-1 ring-inset',
  'badge-modern':
    'size-max flex items-center whitespace-nowrap rounded-md ring-1 ring-inset shadow-xs',
};

const MODERN_ROOT = 'bg-primary text-secondary ring-primary';

function rootColor(type: BadgeType, color: BadgeColor): string {
  return type === 'badge-modern' ? MODERN_ROOT : FILLED[color].root;
}

const PLAIN_SIZES: Readonly<Record<BadgeType, Record<BadgeSize, string>>> = {
  'pill-color': {
    sm: 'py-0.5 px-2 text-xs font-medium',
    md: 'py-0.5 px-2.5 text-sm font-medium',
    lg: 'py-1 px-3 text-sm font-medium',
  },
  'badge-color': {
    sm: 'py-0.5 px-1.5 text-xs font-medium',
    md: 'py-0.5 px-2 text-sm font-medium',
    lg: 'py-1 px-2.5 text-sm font-medium rounded-lg',
  },
  'badge-modern': {
    sm: 'py-0.5 px-1.5 text-xs font-medium',
    md: 'py-0.5 px-2 text-sm font-medium',
    lg: 'py-1 px-2.5 text-sm font-medium rounded-lg',
  },
};

export interface BadgeProps {
  readonly type?: BadgeType;
  readonly size?: BadgeSize;
  readonly color?: BadgeColor;
  readonly children: ReactNode;
  readonly className?: string;
}

export function Badge({
  type = 'pill-color',
  size = 'md',
  color = 'gray',
  children,
  className,
}: BadgeProps): ReactElement {
  return (
    <span
      className={cx(
        COMMON[type],
        PLAIN_SIZES[type][size],
        rootColor(type, color),
        className
      )}
    >
      {children}
    </span>
  );
}

const DOT_SIZES: Readonly<Record<BadgeType, Record<BadgeSize, string>>> = {
  'pill-color': {
    sm: 'gap-1 py-0.5 pl-1.5 pr-2 text-xs font-medium',
    md: 'gap-1.5 py-0.5 pl-2 pr-2.5 text-sm font-medium',
    lg: 'gap-1.5 py-1 pl-2.5 pr-3 text-sm font-medium',
  },
  'badge-color': {
    sm: 'gap-1 py-0.5 px-1.5 text-xs font-medium',
    md: 'gap-1.5 py-0.5 px-2 text-sm font-medium',
    lg: 'gap-1.5 py-1 px-2.5 text-sm font-medium rounded-lg',
  },
  'badge-modern': {
    sm: 'gap-1 py-0.5 px-1.5 text-xs font-medium',
    md: 'gap-1.5 py-0.5 px-2 text-sm font-medium',
    lg: 'gap-1.5 py-1 px-2.5 text-sm font-medium rounded-lg',
  },
};

export interface BadgeWithDotProps {
  readonly type?: BadgeType;
  readonly size?: BadgeSize;
  readonly color?: BadgeColor;
  readonly children: ReactNode;
  readonly className?: string;
}

export function BadgeWithDot({
  type = 'pill-color',
  size = 'md',
  color = 'gray',
  children,
  className,
}: BadgeWithDotProps): ReactElement {
  return (
    <span
      className={cx(
        COMMON[type],
        DOT_SIZES[type][size],
        rootColor(type, color),
        className
      )}
    >
      <svg
        width="8"
        height="8"
        viewBox="0 0 8 8"
        fill="none"
        aria-hidden="true"
        className={FILLED[color].addon}
      >
        <circle
          cx="4"
          cy="4"
          r="2.5"
          fill="currentColor"
          stroke="currentColor"
        />
      </svg>
      {children}
    </span>
  );
}

interface IconSides {
  readonly leading: string;
  readonly trailing: string;
}

const ICON_SIZES: Readonly<Record<BadgeType, Record<BadgeSize, IconSides>>> = {
  'pill-color': {
    sm: {
      trailing: 'gap-0.5 py-0.5 pl-2 pr-1.5 text-xs font-medium',
      leading: 'gap-0.5 py-0.5 pr-2 pl-1.5 text-xs font-medium',
    },
    md: {
      trailing: 'gap-1 py-0.5 pl-2.5 pr-2 text-sm font-medium',
      leading: 'gap-1 py-0.5 pr-2.5 pl-2 text-sm font-medium',
    },
    lg: {
      trailing: 'gap-1 py-1 pl-3 pr-2.5 text-sm font-medium',
      leading: 'gap-1 py-1 pr-3 pl-2.5 text-sm font-medium',
    },
  },
  'badge-color': {
    sm: {
      trailing: 'gap-0.5 py-0.5 pl-2 pr-1.5 text-xs font-medium',
      leading: 'gap-0.5 py-0.5 pr-2 pl-1.5 text-xs font-medium',
    },
    md: {
      trailing: 'gap-1 py-0.5 pl-2 pr-1.5 text-sm font-medium',
      leading: 'gap-1 py-0.5 pr-2 pl-1.5 text-sm font-medium',
    },
    lg: {
      trailing: 'gap-1 py-1 pl-2.5 pr-2 text-sm font-medium rounded-lg',
      leading: 'gap-1 py-1 pr-2.5 pl-2 text-sm font-medium rounded-lg',
    },
  },
  'badge-modern': {
    sm: {
      trailing: 'gap-0.5 py-0.5 pl-2 pr-1.5 text-xs font-medium',
      leading: 'gap-0.5 py-0.5 pr-2 pl-1.5 text-xs font-medium',
    },
    md: {
      trailing: 'gap-1 py-0.5 pl-2 pr-1.5 text-sm font-medium',
      leading: 'gap-1 py-0.5 pr-2 pl-1.5 text-sm font-medium',
    },
    lg: {
      trailing: 'gap-1 py-1 pl-2.5 pr-2 text-sm font-medium rounded-lg',
      leading: 'gap-1 py-1 pr-2.5 pl-2 text-sm font-medium rounded-lg',
    },
  },
};

export interface BadgeWithIconProps {
  readonly type?: BadgeType;
  readonly size?: BadgeSize;
  readonly color?: BadgeColor;
  readonly iconLeading?: IconComponent;
  readonly iconTrailing?: IconComponent;
  readonly children: ReactNode;
  readonly className?: string;
}

export function BadgeWithIcon({
  type = 'pill-color',
  size = 'md',
  color = 'gray',
  iconLeading,
  iconTrailing,
  children,
  className,
}: BadgeWithIconProps): ReactElement {
  const side = iconLeading === undefined ? 'trailing' : 'leading';
  const iconClass = cx(FILLED[color].addon, 'size-3 stroke-3');
  return (
    <span
      className={cx(
        COMMON[type],
        ICON_SIZES[type][size][side],
        rootColor(type, color),
        className
      )}
    >
      {renderIcon(iconLeading, {className: iconClass, 'aria-hidden': true})}
      {children}
      {renderIcon(iconTrailing, {className: iconClass, 'aria-hidden': true})}
    </span>
  );
}
