/**
 * A list of choices drawn by the browser.
 *
 * Ported from shadcn/ui (MIT, see LICENSE-shadcn-ui.txt): `native-select`,
 * Base UI edition.
 */
import {ChevronDownIcon} from 'lucide-react';
import type {ComponentProps, ReactElement} from 'react';

import {cx} from './cx.js';

export const NATIVE_SELECT_SIZES = ['default', 'sm'] as const;
export type NativeSelectSize = (typeof NATIVE_SELECT_SIZES)[number];

export interface NativeSelectProps extends Omit<
  ComponentProps<'select'>,
  'size'
> {
  readonly size?: NativeSelectSize;
}

export function NativeSelect({
  className,
  size = 'default',
  ...props
}: NativeSelectProps): ReactElement {
  return (
    <div
      className={cx(
        'group/native-select relative w-fit has-[select:disabled]:opacity-50',
        className
      )}
      data-slot="native-select-wrapper"
      data-size={size}
    >
      <select
        data-slot="native-select"
        data-size={size}
        className="h-8 w-full min-w-0 appearance-none rounded-lg border border-input bg-card py-1 pr-8 pl-2.5 text-sm text-foreground transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-[size=sm]:h-7 data-[size=sm]:rounded-md data-[size=sm]:py-0.5"
        {...props}
      />
      <ChevronDownIcon
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground select-none"
        aria-hidden="true"
        data-slot="native-select-icon"
      />
    </div>
  );
}

export function NativeSelectOption({
  className,
  ...props
}: ComponentProps<'option'>): ReactElement {
  return (
    <option
      data-slot="native-select-option"
      className={cx('bg-[Canvas] text-[CanvasText]', className)}
      {...props}
    />
  );
}
