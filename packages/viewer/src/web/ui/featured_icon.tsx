/**
 * An icon given weight by a tinted, bordered or ringed container.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `components/foundations/featured-icon/featured-icon.tsx`.
 */
import {isValidElement, type ReactElement, type ReactNode} from 'react';

import {cx} from './cx.js';
import {renderIcon, type IconSource} from './icon.js';

/**
 * The treatments a featured icon comes in: `light` is a tinted circle,
 * `modern` a white rounded square with a border, `outline` the bare icon
 * inside two fading rings.
 */
export const FEATURED_ICON_THEMES = ['light', 'modern', 'outline'] as const;
/** One of the treatments a featured icon comes in. */
export type FeaturedIconTheme = (typeof FEATURED_ICON_THEMES)[number];

/** The colours a featured icon comes in. */
export const FEATURED_ICON_COLORS = [
  'brand',
  'gray',
  'error',
  'warning',
  'success',
] as const;
/** One of the colours a featured icon comes in. */
export type FeaturedIconColor = (typeof FEATURED_ICON_COLORS)[number];

/** The sizes a featured icon comes in. */
export const FEATURED_ICON_SIZES = ['sm', 'md', 'lg', 'xl'] as const;
/** One of the sizes a featured icon comes in. */
export type FeaturedIconSize = (typeof FEATURED_ICON_SIZES)[number];

const ICON_SIZES: Readonly<Record<FeaturedIconSize, string>> = {
  sm: '*:data-icon:size-4 *:data-icon:stroke-[2.25px]',
  md: '*:data-icon:size-5',
  lg: '*:data-icon:size-6',
  xl: '*:data-icon:size-7',
};

interface ThemeClasses {
  readonly base: string;
  readonly sizes: Readonly<Record<FeaturedIconSize, string>>;
  readonly colors: Readonly<Record<FeaturedIconColor, string>>;
}

const THEMES: Readonly<Record<FeaturedIconTheme, ThemeClasses>> = {
  light: {
    base: 'rounded-full',
    sizes: {
      sm: 'size-8',
      md: 'size-10',
      lg: 'size-12',
      xl: 'size-14',
    },
    colors: {
      brand: 'bg-brand-secondary text-featured-icon-light-fg-brand',
      gray: 'bg-tertiary text-featured-icon-light-fg-gray',
      error: 'bg-error-secondary text-featured-icon-light-fg-error',
      warning: 'bg-warning-secondary text-featured-icon-light-fg-warning',
      success: 'bg-success-secondary text-featured-icon-light-fg-success',
    },
  },
  modern: {
    base: 'bg-primary shadow-xs-skeuomorphic ring-1 ring-primary ring-inset',
    sizes: {
      sm: 'size-8 rounded-md',
      md: 'size-10 rounded-lg',
      lg: 'size-12 rounded-[10px]',
      xl: 'size-14 rounded-xl',
    },
    colors: {
      brand: 'text-fg-brand-primary',
      gray: 'text-fg-secondary',
      error: 'text-fg-error-primary',
      warning: 'text-fg-warning-primary',
      success: 'text-fg-success-primary',
    },
  },
  outline: {
    base: 'before:absolute before:rounded-full before:border-2 after:absolute after:rounded-full after:border-2',
    sizes: {
      sm: 'size-4 before:size-6 after:size-8.5',
      md: 'size-5 before:size-7 after:size-9.5',
      lg: 'size-6 before:size-8 after:size-10.5',
      xl: 'size-7 before:size-9 after:size-11.5',
    },
    colors: {
      brand:
        'text-fg-brand-primary before:border-fg-brand-primary/30 after:border-fg-brand-primary/10',
      gray: 'text-fg-tertiary before:border-fg-tertiary/30 after:border-fg-tertiary/10',
      error:
        'text-fg-error-primary before:border-fg-error-primary/30 after:border-fg-error-primary/10',
      warning:
        'text-fg-warning-primary before:border-fg-warning-primary/30 after:border-fg-warning-primary/10',
      success:
        'text-fg-success-primary before:border-fg-success-primary/30 after:border-fg-success-primary/10',
    },
  },
};

export interface FeaturedIconProps {
  /** The icon: a component taking `className`, or an element. */
  readonly icon?: IconSource;
  /** Default `light`. */
  readonly theme?: FeaturedIconTheme;
  /** Default `brand`. */
  readonly color?: FeaturedIconColor;
  /** Default `sm`. */
  readonly size?: FeaturedIconSize;
  /** Extra content inside the container, beside the icon. */
  readonly children?: ReactNode;
  readonly className?: string;
}

/** An icon inside a decorative container. */
export function FeaturedIcon({
  icon,
  theme = 'light',
  color = 'brand',
  size = 'sm',
  children,
  className,
}: FeaturedIconProps): ReactElement {
  return (
    <div
      data-featured-icon
      className={cx(
        'relative flex shrink-0 items-center justify-center',
        ICON_SIZES[size],
        THEMES[theme].base,
        THEMES[theme].sizes[size],
        THEMES[theme].colors[color],
        className
      )}
    >
      {isValidElement(icon) ? (
        <div className="z-1">{icon}</div>
      ) : (
        renderIcon(icon, {'data-icon': true, className: 'z-1'})
      )}

      {children}
    </div>
  );
}
