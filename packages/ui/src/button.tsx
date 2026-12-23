/**
 * The button: the browser's own, or a link drawn as one when given `render`.
 *
 * Ported from shadcn/ui (MIT, see LICENSE-shadcn-ui.txt): `button`, Base UI
 * edition.
 */
import {Button as ButtonPrimitive} from '@base-ui/react/button';
import {cva} from 'class-variance-authority';
import type {ComponentProps, ReactElement} from 'react';

import {cx} from './cx.js';

export const BUTTON_VARIANTS = [
  'default',
  'outline',
  'secondary',
  'ghost',
  'destructive',
  'link',
] as const;
export type ButtonVariant = (typeof BUTTON_VARIANTS)[number];

export const BUTTON_SIZES = [
  'default',
  'xs',
  'sm',
  'lg',
  'icon',
  'icon-xs',
  'icon-sm',
  'icon-lg',
] as const;
export type ButtonSize = (typeof BUTTON_SIZES)[number];

const VARIANTS: Readonly<Record<ButtonVariant, string>> = {
  default: 'bg-primary text-primary-foreground hover:bg-accent-strong',
  outline:
    'border-border bg-card hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground',
  secondary:
    'bg-secondary text-secondary-foreground hover:bg-secondary/80 aria-expanded:bg-secondary aria-expanded:text-secondary-foreground',
  ghost:
    'hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground',
  destructive:
    'bg-destructive/8 text-destructive hover:bg-destructive/20 hover:text-danger-strong focus-visible:border-destructive/40 focus-visible:ring-destructive/20',
  link: 'text-accent-strong underline-offset-4 hover:underline',
};

const SIZES: Readonly<Record<ButtonSize, string>> = {
  default:
    'h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
  xs: "h-6 gap-1 rounded-md px-2 text-xs has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
  sm: "h-7 gap-1 rounded-md px-2.5 text-[0.8rem] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
  lg: 'h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
  icon: 'size-8',
  'icon-xs': "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
  'icon-sm': 'size-7 rounded-md',
  'icon-lg': 'size-9',
};

const buttonClasses = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {variants: {variant: VARIANTS, size: SIZES}}
);

export interface ButtonProps extends Omit<ButtonPrimitive.Props, 'className'> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly className?: string;
}

function classesOf(
  variant: ButtonVariant,
  size: ButtonSize,
  className: string | undefined
): string {
  return cx(
    buttonClasses({variant, size}),
    // A link sits in a line of text: it takes no box of its own.
    variant === 'link' && 'h-auto rounded-sm px-0 py-0',
    className
  );
}

export function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonProps): ReactElement {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={classesOf(variant, size, className)}
      {...props}
    />
  );
}

export interface ButtonLinkProps extends Omit<
  ComponentProps<'a'>,
  'className'
> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly className?: string;
}

/** A link drawn as a button. It stays a link: it goes to an address. */
export function ButtonLink({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonLinkProps): ReactElement {
  return (
    <a
      data-slot="button"
      className={classesOf(variant, size, className)}
      {...props}
    />
  );
}
