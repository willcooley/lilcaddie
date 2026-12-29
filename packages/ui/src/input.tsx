/**
 * A one-line text field.
 *
 * Ported from shadcn/ui (MIT, see LICENSE-shadcn-ui.txt): `input`, Base UI
 * edition.
 */
import {Input as InputPrimitive} from '@base-ui/react/input';
import type {ComponentProps, ReactElement} from 'react';

import {cx} from './cx.js';

export function Input({
  className,
  type,
  ...props
}: ComponentProps<'input'>): ReactElement {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cx(
        'h-8 w-full min-w-0 rounded-lg border border-input bg-card px-2.5 py-1 text-base text-foreground transition-colors outline-ring placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm',
        className
      )}
      {...props}
    />
  );
}
