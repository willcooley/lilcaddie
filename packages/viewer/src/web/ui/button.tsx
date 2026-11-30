/**
 * Buttons: the labelled button (which is a link when given `href`), the
 * icon-only utility button, and the close button.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `components/base/buttons/button.tsx`, `button-utility.tsx` and
 * `close-button.tsx`.
 */
import {X as CloseIcon} from '@untitledui/icons';
import type {ReactElement, ReactNode} from 'react';
import {
  Button as AriaButton,
  Link as AriaLink,
  composeRenderProps,
  type ButtonProps as AriaButtonProps,
  type LinkProps as AriaLinkProps,
} from 'react-aria-components';

import {cx, sortCx} from './cx.js';
import {renderIcon, type IconSource} from './icon.js';
import {Tooltip, type TooltipPlacement} from './tooltip.js';

/** The sizes a `Button` comes in. */
export const BUTTON_SIZES = ['xs', 'sm', 'md', 'lg'] as const;
/** One of the sizes a `Button` comes in. */
export type ButtonSize = (typeof BUTTON_SIZES)[number];

/** The colour treatments a `Button` comes in. */
export const BUTTON_COLORS = [
  'primary',
  'secondary',
  'tertiary',
  'link-color',
  'link-gray',
  'primary-destructive',
  'secondary-destructive',
] as const;
/** One of the colour treatments a `Button` comes in. */
export type ButtonColor = (typeof BUTTON_COLORS)[number];

const COMMON = sortCx({
  root: [
    'group relative inline-flex h-max cursor-pointer items-center justify-center whitespace-nowrap outline-brand transition duration-100 ease-linear before:absolute focus-visible:outline-2 focus-visible:outline-offset-2',
    // Disabled styles
    'disabled:cursor-not-allowed disabled:opacity-50',
    // Icons passed as elements carry `data-icon` themselves.
    '*:data-icon:pointer-events-none *:data-icon:size-5 *:data-icon:shrink-0 *:data-icon:transition-inherit-all',
  ].join(' '),
  icon: 'pointer-events-none size-5 shrink-0 transition-inherit-all',
});

const SIZES: Readonly<
  Record<ButtonSize, {readonly root: string; readonly linkRoot: string}>
> = {
  xs: {
    root: [
      'gap-1 rounded-lg px-2.5 py-1.5 text-sm font-semibold before:rounded-[7px] data-icon-only:p-2',
      '*:data-icon:size-4 *:data-icon:stroke-[2.25px]',
    ].join(' '),
    linkRoot: 'gap-1 *:data-text:underline-offset-3',
  },
  sm: {
    root: 'gap-1 rounded-lg px-3 py-2 text-sm font-semibold before:rounded-[7px] data-icon-only:p-2',
    linkRoot: 'gap-1 *:data-text:underline-offset-3',
  },
  md: {
    root: 'gap-1 rounded-lg px-3.5 py-2.5 text-sm font-semibold before:rounded-[7px] data-icon-only:p-2.5',
    linkRoot: 'gap-1 *:data-text:underline-offset-4',
  },
  lg: {
    root: 'gap-1.5 rounded-lg px-4 py-2.5 text-md font-semibold before:rounded-[7px] data-icon-only:p-3',
    linkRoot: 'gap-1.5 *:data-text:underline-offset-4',
  },
};

const COLORS: Readonly<Record<ButtonColor, string>> = {
  primary: [
    'bg-brand-solid text-white shadow-xs-skeuomorphic ring-1 ring-transparent ring-inset hover:bg-brand-solid_hover data-loading:bg-brand-solid_hover',
    // Inner border gradient
    'before:absolute before:inset-px before:border before:border-white/12 before:mask-b-from-0%',
    // Icon styles
    '*:data-icon:text-white/60 hover:*:data-icon:text-white/70',
  ].join(' '),
  secondary: [
    'bg-primary text-secondary shadow-xs-skeuomorphic ring-1 ring-primary ring-inset hover:bg-primary_hover hover:text-secondary_hover data-loading:bg-primary_hover',
    // Icon styles
    '*:data-icon:text-fg-quaternary hover:*:data-icon:text-fg-quaternary_hover',
  ].join(' '),
  tertiary: [
    'text-tertiary hover:bg-primary_hover hover:text-tertiary_hover data-loading:bg-primary_hover',
    // Icon styles
    '*:data-icon:text-fg-quaternary hover:*:data-icon:text-fg-quaternary_hover',
  ].join(' '),
  'link-color': [
    'justify-normal rounded p-0! text-brand-secondary hover:text-brand-secondary_hover',
    // Inner text underline
    '*:data-text:underline *:data-text:decoration-transparent hover:*:data-text:decoration-fg-brand-secondary_alt',
    // Icon styles
    '*:data-icon:text-fg-brand-secondary_alt hover:*:data-icon:text-fg-brand-secondary_hover',
  ].join(' '),
  'link-gray': [
    'justify-normal rounded p-0! text-tertiary hover:text-tertiary_hover',
    // Inner text underline
    '*:data-text:underline *:data-text:decoration-transparent hover:*:data-text:decoration-fg-quaternary',
    // Icon styles
    '*:data-icon:text-fg-quaternary hover:*:data-icon:text-fg-quaternary_hover',
  ].join(' '),
  'primary-destructive': [
    'bg-error-solid text-white shadow-xs-skeuomorphic ring-1 ring-transparent outline-error ring-inset hover:bg-error-solid_hover data-loading:bg-error-solid_hover',
    // Inner border gradient
    'before:absolute before:inset-px before:border before:border-white/12 before:mask-b-from-0%',
    // Icon styles
    '*:data-icon:text-white/60 hover:*:data-icon:text-white/70',
  ].join(' '),
  'secondary-destructive': [
    'bg-primary text-error-primary shadow-xs-skeuomorphic ring-1 ring-error_subtle outline-error ring-inset hover:bg-error-primary hover:text-error-primary_hover data-loading:bg-error-primary',
    // Icon styles
    '*:data-icon:text-fg-error-secondary hover:*:data-icon:text-fg-error-primary',
  ].join(' '),
};

/** What a button and a link button have in common. */
export interface ButtonCommonProps {
  /** Default `sm`. */
  readonly size?: ButtonSize;
  /** Default `primary`. */
  readonly color?: ButtonColor;
  /** An icon before the label: a component taking `className`, or an element. */
  readonly iconLeading?: IconSource;
  /** An icon after the label: a component taking `className`, or an element. */
  readonly iconTrailing?: IconSource;
  /** Disables the button and dims it. */
  readonly isDisabled?: boolean;
  /** Shows a spinner in place of the content and ignores presses. */
  readonly isLoading?: boolean;
  /** Keeps the label visible beside the spinner while loading. */
  readonly showTextWhileLoading?: boolean;
  /** Removes the small horizontal padding around the label. */
  readonly noTextPadding?: boolean;
  /** The label. With an icon and no label, the button is square. */
  readonly children?: ReactNode;
  readonly className?: string;
}

/** A `Button` that is a `<button>`: every react-aria button prop applies. */
export interface ButtonProps
  extends
    ButtonCommonProps,
    Omit<
      AriaButtonProps,
      'children' | 'className' | 'style' | 'isDisabled' | 'isPending'
    > {
  readonly href?: undefined;
}

/** A `Button` that is a link: every react-aria link prop applies. */
export interface ButtonLinkProps
  extends
    ButtonCommonProps,
    Omit<
      AriaLinkProps,
      'children' | 'className' | 'style' | 'isDisabled' | 'href'
    > {
  /** Where the link goes. Its presence is what makes the button a link. */
  readonly href: string;
}

/** The spinner a loading button shows. */
function loadingIcon(showText: boolean): ReactElement {
  return (
    <svg
      fill="none"
      data-icon="loading"
      viewBox="0 0 20 20"
      className={cx(
        COMMON.icon,
        !showText &&
          'absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2'
      )}
    >
      <circle
        className="stroke-current opacity-30"
        cx="10"
        cy="10"
        r="8"
        fill="none"
        strokeWidth="2"
      />
      <circle
        className="origin-center animate-spin stroke-current"
        cx="10"
        cy="10"
        r="8"
        fill="none"
        strokeWidth="2"
        strokeDasharray="12.5 50"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * A button in Untitled UI's styles. Given `href` it renders a react-aria
 * `Link` that looks the same; otherwise a react-aria `Button` of
 * `type="button"` unless `type` says otherwise.
 */
export function Button(props: ButtonProps | ButtonLinkProps): ReactElement {
  const {
    size = 'sm',
    color = 'primary',
    iconLeading,
    iconTrailing,
    isDisabled = false,
    isLoading = false,
    showTextWhileLoading = false,
    noTextPadding = false,
    children,
    className,
    ...rest
  } = props;

  const hasLabel = children != null && children !== false && children !== '';
  const isIconOnly =
    (iconLeading !== undefined || iconTrailing !== undefined) && !hasLabel;
  const isLinkType = color === 'link-color' || color === 'link-gray';
  const isLink = rest.href !== undefined;

  const content = (
    <>
      {renderIcon(iconLeading, {
        'data-icon': 'leading',
        className: COMMON.icon,
      })}
      {isLoading && loadingIcon(showTextWhileLoading)}
      {hasLabel && (
        <span
          data-text
          className={cx(
            'transition-inherit-all',
            !(isLinkType || noTextPadding) && 'px-0.5'
          )}
        >
          {children}
        </span>
      )}
      {renderIcon(iconTrailing, {
        'data-icon': 'trailing',
        className: COMMON.icon,
      })}
    </>
  );

  const classes = cx(
    COMMON.root,
    SIZES[size].root,
    COLORS[color],
    isLinkType && SIZES[size].linkRoot,
    (isLoading || (isLink && isDisabled)) && 'pointer-events-none',
    // While loading, hide everything except the spinner (and the label, if
    // it was asked to stay).
    isLoading &&
      (showTextWhileLoading
        ? '[&>*:not([data-icon=loading]):not([data-text])]:hidden'
        : '[&>*:not([data-icon=loading])]:invisible'),
    className
  );
  const dataLoading = isLoading ? true : undefined;
  const dataIconOnly = isIconOnly ? true : undefined;

  if (rest.href !== undefined) {
    return (
      <AriaLink
        data-loading={dataLoading}
        data-icon-only={dataIconOnly}
        {...rest}
        // Without an href a disabled link cannot be opened in a new tab.
        href={isDisabled ? undefined : rest.href}
        isDisabled={isDisabled}
        className={classes}
      >
        {content}
      </AriaLink>
    );
  }

  return (
    <AriaButton
      data-loading={dataLoading}
      data-icon-only={dataIconOnly}
      {...rest}
      type={rest.type ?? 'button'}
      isDisabled={isDisabled}
      isPending={isLoading}
      className={classes}
    >
      {content}
    </AriaButton>
  );
}

/** The sizes a `ButtonUtility` comes in. */
export const BUTTON_UTILITY_SIZES = ['xs', 'sm'] as const;
/** One of the sizes a `ButtonUtility` comes in. */
export type ButtonUtilitySize = (typeof BUTTON_UTILITY_SIZES)[number];

/** The colour treatments a `ButtonUtility` comes in. */
export const BUTTON_UTILITY_COLORS = ['secondary', 'tertiary'] as const;
/** One of the colour treatments a `ButtonUtility` comes in. */
export type ButtonUtilityColor = (typeof BUTTON_UTILITY_COLORS)[number];

const UTILITY_COLORS: Readonly<Record<ButtonUtilityColor, string>> = {
  secondary:
    'bg-primary text-fg-quaternary shadow-xs-skeuomorphic ring-1 ring-primary ring-inset hover:bg-primary_hover hover:text-fg-quaternary_hover disabled:shadow-xs',
  tertiary:
    'text-fg-quaternary hover:bg-primary_hover hover:text-fg-quaternary_hover',
};

export interface ButtonUtilityProps extends Omit<
  AriaButtonProps,
  'children' | 'className' | 'style'
> {
  /** The icon: a component taking `className`, or an element. */
  readonly icon: IconSource;
  /** Default `sm`. */
  readonly size?: ButtonUtilitySize;
  /** Default `secondary`. */
  readonly color?: ButtonUtilityColor;
  /**
   * Shown on hover and focus, and used as the accessible name unless
   * `aria-label` is given.
   */
  readonly tooltip?: string;
  /** Default `top`. */
  readonly tooltipPlacement?: TooltipPlacement;
  readonly className?: string;
}

/**
 * A small button that is only an icon. Give it `tooltip` or `aria-label`,
 * or it has no accessible name.
 */
export function ButtonUtility({
  tooltip,
  className,
  isDisabled,
  icon,
  size = 'sm',
  color = 'secondary',
  tooltipPlacement = 'top',
  ...props
}: ButtonUtilityProps): ReactElement {
  const button = (
    <AriaButton
      aria-label={tooltip}
      {...props}
      type={props.type ?? 'button'}
      isDisabled={isDisabled}
      className={cx(
        'group relative inline-flex h-max cursor-pointer items-center justify-center rounded-md p-1.5 outline-focus-ring transition duration-100 ease-linear focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
        UTILITY_COLORS[color],

        // Icon styles
        '*:data-icon:pointer-events-none *:data-icon:shrink-0 *:data-icon:text-current *:data-icon:transition-inherit-all',
        size === 'xs' ? '*:data-icon:size-4' : '*:data-icon:size-5',

        className
      )}
    >
      {renderIcon(icon, {'data-icon': true})}
    </AriaButton>
  );

  if (tooltip === undefined || tooltip === '') return button;

  return (
    <Tooltip
      title={tooltip}
      placement={tooltipPlacement}
      isDisabled={isDisabled}
      offset={size === 'xs' ? 4 : 6}
    >
      {button}
    </Tooltip>
  );
}

/** The sizes a `CloseButton` comes in. */
export const CLOSE_BUTTON_SIZES = ['xs', 'sm', 'md', 'lg'] as const;
/** One of the sizes a `CloseButton` comes in. */
export type CloseButtonSize = (typeof CLOSE_BUTTON_SIZES)[number];

/** The backgrounds a `CloseButton` is drawn for. */
export const CLOSE_BUTTON_THEMES = ['light', 'dark'] as const;
/** One of the backgrounds a `CloseButton` is drawn for. */
export type CloseButtonTheme = (typeof CLOSE_BUTTON_THEMES)[number];

const CLOSE_SIZES: Readonly<
  Record<CloseButtonSize, {readonly root: string; readonly icon: string}>
> = {
  xs: {root: 'size-7', icon: 'size-4'},
  sm: {root: 'size-9', icon: 'size-5'},
  md: {root: 'size-10', icon: 'size-5'},
  lg: {root: 'size-11', icon: 'size-6'},
};

const CLOSE_THEMES: Readonly<Record<CloseButtonTheme, string>> = {
  light:
    'text-fg-quaternary hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2 focus-visible:outline-offset-2 outline-focus-ring',
  dark: 'text-fg-white/70 hover:text-fg-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 outline-focus-ring',
};

export interface CloseButtonProps extends Omit<AriaButtonProps, 'children'> {
  /** `light` for a light background (the default), `dark` for a dark one. */
  readonly theme?: CloseButtonTheme;
  /** Default `sm`. */
  readonly size?: CloseButtonSize;
  /** The accessible name. Default "Close". */
  readonly label?: string;
}

/**
 * An X button. Its react-aria slot is `close` unless `slot` says otherwise,
 * so inside a `Dialog` it closes the dialog with no handler; pass
 * `slot={null}` to opt out.
 */
export function CloseButton({
  label,
  className,
  size = 'sm',
  theme = 'light',
  slot = 'close',
  ...otherProps
}: CloseButtonProps): ReactElement {
  return (
    <AriaButton
      {...otherProps}
      slot={slot}
      aria-label={label ?? 'Close'}
      className={composeRenderProps(className, value =>
        cx(
          'flex cursor-pointer items-center justify-center rounded-lg p-2 transition duration-100 ease-linear focus:outline-hidden',
          CLOSE_SIZES[size].root,
          CLOSE_THEMES[theme],
          value
        )
      )}
    >
      <CloseIcon
        aria-hidden="true"
        className={cx(
          'shrink-0 transition-inherit-all',
          CLOSE_SIZES[size].icon
        )}
      />
    </AriaButton>
  );
}
