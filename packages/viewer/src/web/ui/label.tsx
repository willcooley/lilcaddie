/**
 * The label of a form control.
 *
 * Ported from shadcn/ui (MIT, see LICENSE-shadcn-ui.txt): `label`, Base UI
 * edition.
 */
import type {ComponentProps, ReactElement} from 'react';

import {cx} from './cx.js';

export function Label({
  className,
  ...props
}: ComponentProps<'label'>): ReactElement {
  return (
    <label
      data-slot="label"
      className={cx(
        'flex items-center gap-2 text-sm leading-none font-medium text-secondary-foreground select-none peer-disabled:cursor-not-allowed peer-disabled:opacity-50',
        className
      )}
      {...props}
    />
  );
}
