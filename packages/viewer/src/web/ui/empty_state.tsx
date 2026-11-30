/**
 * What a page shows where there is nothing to show yet: an icon, a title, a
 * sentence, and what to do about it.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `components/application/empty-state/empty-state.tsx`.
 */
import {SearchLg} from '@untitledui/icons';
import {
  createContext,
  createElement,
  useContext,
  type ComponentProps,
  type ReactElement,
} from 'react';

import {cx} from './cx.js';
import {
  FeaturedIcon,
  type FeaturedIconProps,
  type FeaturedIconSize,
} from './featured_icon.js';

/** The sizes an empty state comes in. */
export const EMPTY_STATE_SIZES = ['sm', 'md', 'lg'] as const;
/** One of the sizes an empty state comes in. */
export type EmptyStateSize = (typeof EMPTY_STATE_SIZES)[number];

const EMPTY_STATE_SIZE_CONTEXT = createContext<EmptyStateSize>('lg');

export interface EmptyStateProps extends ComponentProps<'div'> {
  /**
   * Scales the icon, the type and the spacing of everything inside.
   * Default `lg`.
   */
  readonly size?: EmptyStateSize;
}

/**
 * The root: a centred column. Inside go an `EmptyStateHeader` (with an
 * `EmptyStateFeaturedIcon`), an `EmptyStateContent` (with a title and a
 * description) and an `EmptyStateFooter` (with buttons).
 */
export function EmptyState({
  size = 'lg',
  className,
  ...props
}: EmptyStateProps): ReactElement {
  return (
    <EMPTY_STATE_SIZE_CONTEXT.Provider value={size}>
      <div
        {...props}
        className={cx(
          'mx-auto flex w-full max-w-lg flex-col items-center justify-center',
          className
        )}
      />
    </EMPTY_STATE_SIZE_CONTEXT.Provider>
  );
}

/** The top of an empty state, holding its icon. */
export function EmptyStateHeader({
  className,
  ...props
}: ComponentProps<'header'>): ReactElement {
  const size = useContext(EMPTY_STATE_SIZE_CONTEXT);
  return (
    <header
      {...props}
      className={cx('relative mb-4', size !== 'sm' && 'mb-5', className)}
    />
  );
}

/** The featured-icon size an empty state of each size uses by default. */
function defaultIconSize(rootSize: EmptyStateSize): FeaturedIconSize {
  return rootSize === 'lg' ? 'xl' : 'lg';
}

/**
 * The icon of an empty state: a `FeaturedIcon` that is gray, `modern` and a
 * magnifying glass unless told otherwise, sized to the empty state.
 */
export function EmptyStateFeaturedIcon({
  color = 'gray',
  theme = 'modern',
  icon = SearchLg,
  size,
  ...props
}: FeaturedIconProps): ReactElement {
  const rootSize = useContext(EMPTY_STATE_SIZE_CONTEXT);
  return (
    <FeaturedIcon
      {...props}
      color={color}
      theme={theme}
      icon={icon}
      size={size ?? defaultIconSize(rootSize)}
    />
  );
}

/** The middle of an empty state, holding its title and description. */
export function EmptyStateContent({
  className,
  ...props
}: ComponentProps<'div'>): ReactElement {
  const size = useContext(EMPTY_STATE_SIZE_CONTEXT);
  return (
    <div
      {...props}
      className={cx(
        'z-10 mb-6 flex w-full max-w-88 flex-col items-center justify-center gap-1',
        size !== 'sm' && 'mb-8 gap-2',
        className
      )}
    />
  );
}

export interface EmptyStateTitleProps extends ComponentProps<'h2'> {
  /** The heading element to use, to fit the page's outline. Default `h2`. */
  readonly level?: 1 | 2 | 3 | 4;
}

const HEADINGS = {1: 'h1', 2: 'h2', 3: 'h3', 4: 'h4'} as const;

/** The title of an empty state: a heading. */
export function EmptyStateTitle({
  level = 2,
  className,
  ...props
}: EmptyStateTitleProps): ReactElement {
  const size = useContext(EMPTY_STATE_SIZE_CONTEXT);
  return createElement(HEADINGS[level], {
    ...props,
    className: cx(
      'text-md font-semibold text-primary',
      size === 'md' && 'text-lg font-semibold',
      size === 'lg' && 'text-xl font-semibold',
      className
    ),
  });
}

/** The sentence under the title of an empty state. */
export function EmptyStateDescription({
  className,
  ...props
}: ComponentProps<'p'>): ReactElement {
  const size = useContext(EMPTY_STATE_SIZE_CONTEXT);
  return (
    <p
      {...props}
      className={cx(
        'text-center text-sm text-tertiary',
        size === 'lg' && 'text-md',
        className
      )}
    />
  );
}

/** The bottom of an empty state, holding its buttons in a row. */
export function EmptyStateFooter({
  className,
  ...props
}: ComponentProps<'footer'>): ReactElement {
  return <footer {...props} className={cx('z-10 flex gap-3', className)} />;
}
