/**
 * A modal dialog: the dimmed backdrop, the box, its title and its close
 * button. Focus stays inside while it is open and goes back to what opened
 * it when it closes.
 *
 * Ported from shadcn/ui (MIT, see LICENSE-shadcn-ui.txt): `dialog`, Base UI
 * edition.
 */
import {Dialog as DialogPrimitive} from '@base-ui/react/dialog';
import {XIcon} from 'lucide-react';
import type {ComponentProps, ReactElement} from 'react';

import {Button} from './button.js';
import {cx} from './cx.js';

export function Dialog(props: DialogPrimitive.Root.Props): ReactElement {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

export interface DialogCloseProps extends Omit<
  DialogPrimitive.Close.Props,
  'className'
> {
  readonly className?: string;
}

export function DialogClose(props: DialogCloseProps): ReactElement {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

export interface DialogContentProps extends Omit<
  DialogPrimitive.Popup.Props,
  'className'
> {
  readonly className?: string;
  readonly showCloseButton?: boolean;
}

export function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogContentProps): ReactElement {
  return (
    <DialogPrimitive.Portal data-slot="dialog-portal">
      <DialogPrimitive.Backdrop
        data-slot="dialog-overlay"
        className="fixed inset-0 isolate z-50 bg-overlay/70 duration-100 supports-backdrop-filter:backdrop-blur-xs data-closed:animate-out data-closed:fade-out-0 data-open:animate-in data-open:fade-in-0"
      />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cx(
          'fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-xl bg-popover p-4 text-sm text-popover-foreground shadow-xl ring-1 ring-border duration-100 outline-none sm:max-w-lg data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95',
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Close"
                className="absolute top-2 right-2"
              />
            }
          >
            <XIcon aria-hidden="true" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({
  className,
  ...props
}: ComponentProps<'div'>): ReactElement {
  return (
    <div
      data-slot="dialog-header"
      className={cx('flex flex-col gap-2', className)}
      {...props}
    />
  );
}

export function DialogFooter({
  className,
  ...props
}: ComponentProps<'div'>): ReactElement {
  return (
    <div
      data-slot="dialog-footer"
      className={cx(
        '-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t border-border bg-muted/50 p-4 sm:flex-row sm:justify-end',
        className
      )}
      {...props}
    />
  );
}

export interface DialogTitleProps extends Omit<
  DialogPrimitive.Title.Props,
  'className'
> {
  readonly className?: string;
}

export function DialogTitle({
  className,
  ...props
}: DialogTitleProps): ReactElement {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cx(
        'text-base leading-snug font-semibold text-foreground',
        className
      )}
      {...props}
    />
  );
}

export interface DialogDescriptionProps extends Omit<
  DialogPrimitive.Description.Props,
  'className'
> {
  readonly className?: string;
}

export function DialogDescription({
  className,
  ...props
}: DialogDescriptionProps): ReactElement {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cx('text-sm text-muted-foreground', className)}
      {...props}
    />
  );
}
