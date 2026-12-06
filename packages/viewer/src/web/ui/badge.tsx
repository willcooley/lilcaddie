/**
 * The badge: a short label on a tint.
 *
 * Ported from shadcn/ui (MIT, see LICENSE-shadcn-ui.txt): `badge`, Base UI
 * edition. `success` and `warning` are lilcaddie's own, in its proceed and
 * caution colours.
 */
import {cva} from 'class-variance-authority';
import type {ComponentProps, ReactElement} from 'react';

import {cx} from './cx.js';

export const BADGE_VARIANTS = [
  'default',
  'secondary',
  'destructive',
  'outline',
  'success',
  'warning',
] as const;
export type BadgeVariant = (typeof BADGE_VARIANTS)[number];

const VARIANTS: Readonly<Record<BadgeVariant, string>> = {
  default: 'border-primary/25 bg-primary/8 text-accent-strong',
  secondary: 'border-border bg-secondary text-secondary-foreground',
  destructive: 'border-destructive/25 bg-destructive/8 text-danger-strong',
  outline: 'border-border text-foreground',
  success: 'border-proceed/25 bg-proceed/8 text-proceed-strong',
  warning: 'border-caution/25 bg-caution/8 text-caution-strong',
};

const badgeClasses = cva(
  'group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all [&>svg]:pointer-events-none [&>svg]:size-3!',
  {variants: {variant: VARIANTS}}
);

export interface BadgeProps extends Omit<ComponentProps<'span'>, 'className'> {
  readonly variant?: BadgeVariant;
  readonly className?: string;
}

export function Badge({
  className,
  variant = 'secondary',
  ...props
}: BadgeProps): ReactElement {
  return (
    <span
      data-slot="badge"
      data-variant={variant}
      className={cx(badgeClasses({variant}), className)}
      {...props}
    />
  );
}
