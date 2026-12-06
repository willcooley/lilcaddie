/**
 * The card: a framed panel with a header, as the tables sit in.
 *
 * Ported from shadcn/ui (MIT, see LICENSE-shadcn-ui.txt): `card`, Base UI
 * edition.
 */
import type {ComponentProps, ReactElement} from 'react';

import {cx} from './cx.js';

export const CARD_SIZES = ['default', 'sm'] as const;
export type CardSize = (typeof CARD_SIZES)[number];

export interface CardProps extends ComponentProps<'div'> {
  readonly size?: CardSize;
}

export function Card({
  className,
  size = 'default',
  ...props
}: CardProps): ReactElement {
  return (
    <div
      data-slot="card"
      data-size={size}
      className={cx(
        'group/card flex flex-col gap-(--card-spacing) overflow-hidden rounded-xl bg-card py-(--card-spacing) text-sm text-card-foreground shadow-xs ring-1 ring-border [--card-spacing:--spacing(4)] data-[size=sm]:[--card-spacing:--spacing(3)]',
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ...props
}: ComponentProps<'div'>): ReactElement {
  return (
    <div
      data-slot="card-header"
      className={cx(
        'group/card-header grid auto-rows-min items-start gap-1 rounded-t-xl px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)',
        className
      )}
      {...props}
    />
  );
}

export function CardTitle({
  className,
  ...props
}: ComponentProps<'div'>): ReactElement {
  return (
    <div
      data-slot="card-title"
      className={cx(
        'text-base leading-snug font-medium group-data-[size=sm]/card:text-sm',
        className
      )}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: ComponentProps<'div'>): ReactElement {
  return (
    <div
      data-slot="card-description"
      className={cx('text-sm text-muted-foreground', className)}
      {...props}
    />
  );
}

export function CardAction({
  className,
  ...props
}: ComponentProps<'div'>): ReactElement {
  return (
    <div
      data-slot="card-action"
      className={cx(
        'col-start-2 row-span-2 row-start-1 self-start justify-self-end',
        className
      )}
      {...props}
    />
  );
}

export function CardContent({
  className,
  ...props
}: ComponentProps<'div'>): ReactElement {
  return (
    <div
      data-slot="card-content"
      className={cx('px-(--card-spacing)', className)}
      {...props}
    />
  );
}
