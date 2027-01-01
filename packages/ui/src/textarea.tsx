/**
 * A text field of several lines.
 *
 * Ported from shadcn/ui (MIT, see LICENSE-shadcn-ui.txt): `textarea`, Base UI
 * edition.
 */
import type {ComponentProps, ReactElement} from 'react';

import {cx} from './cx.js';

export function Textarea({
  className,
  ...props
}: ComponentProps<'textarea'>): ReactElement {
  return (
    <textarea
      data-slot="textarea"
      className={cx(
        'min-h-16 w-full rounded-lg border border-input bg-card px-2.5 py-2 text-base text-foreground transition-colors outline-ring placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm',
        className
      )}
      {...props}
    />
  );
}
