/**
 * A dialog at the side of the page, as tall as the window, for a look at one
 * thing without leaving the page behind it.
 *
 * Ported from shadcn/ui (MIT, see LICENSE-shadcn-ui.txt): `sheet`, Base UI
 * edition, for the right side alone. It opens and is named as a dialog is:
 * put it in `Dialog`, with a `DialogTitle` inside.
 */
import {Dialog as DialogPrimitive} from '@base-ui/react/dialog';
import {XIcon} from 'lucide-react';
import type {ReactElement} from 'react';

import {Button} from './button.js';
import {cx} from './cx.js';

export interface SheetContentProps extends Omit<
  DialogPrimitive.Popup.Props,
  'className'
> {
  readonly className?: string;
}

export function SheetContent({
  className,
  children,
  ...props
}: SheetContentProps): ReactElement {
  return (
    <DialogPrimitive.Portal data-slot="sheet-portal">
      <DialogPrimitive.Backdrop
        data-slot="sheet-overlay"
        className="fixed inset-0 isolate z-50 bg-overlay/40 duration-100 data-closed:animate-out data-closed:fade-out-0 data-open:animate-in data-open:fade-in-0"
      />
      <DialogPrimitive.Popup
        data-slot="sheet-content"
        className={cx(
          'fixed inset-y-0 right-0 z-50 flex h-dvh w-full flex-col bg-popover text-sm text-popover-foreground shadow-xl ring-1 ring-border duration-200 outline-none sm:max-w-xl data-closed:animate-out data-closed:slide-out-to-right data-open:animate-in data-open:slide-in-from-right',
          className
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close
          data-slot="sheet-close"
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Close"
              className="absolute top-3 right-3"
            />
          }
        >
          <XIcon aria-hidden="true" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}
