/**
 * A modal dialog: the dimmed overlay, the box, and the dialog inside it.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `components/application/modals/modal.tsx`.
 */
import type {ReactElement} from 'react';
import {
  Dialog as AriaDialog,
  Modal as AriaModal,
  ModalOverlay as AriaModalOverlay,
  composeRenderProps,
  type DialogProps as AriaDialogProps,
  type ModalOverlayProps as AriaModalOverlayProps,
} from 'react-aria-components';

import {cx} from './cx.js';

/**
 * Opens the overlay that follows its first child (a button) when that child
 * is pressed: react-aria's `DialogTrigger`, as it is.
 */
export {DialogTrigger} from 'react-aria-components';

/**
 * The dimmed, blurred backdrop that centres a `Modal`. It takes every
 * react-aria `ModalOverlay` prop: `isOpen` with `onOpenChange` to control
 * it, `isDismissable` to close on an outside press.
 */
export function ModalOverlay({
  className,
  ...props
}: AriaModalOverlayProps): ReactElement {
  return (
    <AriaModalOverlay
      {...props}
      className={composeRenderProps(className, (value, state) =>
        cx(
          'fixed inset-0 z-50 flex min-h-dvh w-full items-end justify-center bg-overlay/70 px-4 outline-hidden backdrop-blur-[6px] sm:items-center sm:justify-center sm:px-8',
          // Vertical padding
          'pt-(--modal-pt) pb-(--modal-pb) [--modal-pb:clamp(16px,8vh,64px)] [--modal-pt:16px] sm:[--modal-pb:32px] sm:[--modal-pt:32px]',
          // Animations
          state.isEntering && 'duration-300 ease-out animate-in fade-in',
          state.isExiting && 'duration-200 ease-in animate-out fade-out',
          value
        )
      )}
    />
  );
}

/**
 * The box of a modal, inside a `ModalOverlay`. It is as wide as its place
 * allows: give it a `max-w-*` class.
 */
export function Modal({
  className,
  ...props
}: AriaModalOverlayProps): ReactElement {
  return (
    <AriaModal
      {...props}
      className={composeRenderProps(className, (value, state) =>
        cx(
          'w-full rounded-xl bg-primary align-middle shadow-xl outline-hidden max-sm:overflow-y-auto sm:rounded-2xl',
          // Max height based on the overlay's vertical padding
          'max-h-[calc(var(--visual-viewport-height)-var(--modal-pt)-var(--modal-pb))]',
          // Animations
          state.isEntering && 'duration-300 ease-out animate-in zoom-in-95',
          state.isExiting && 'duration-200 ease-in animate-out zoom-out-95',
          value
        )
      )}
    />
  );
}

/**
 * The dialog inside a `Modal`: it holds the content and scrolls when the
 * content is taller than the modal. Give it `aria-label`, or a react-aria
 * `Heading` with `slot="title"`. Its children may be a function taking
 * `{close}`.
 */
export function Dialog({className, ...props}: AriaDialogProps): ReactElement {
  return (
    <AriaDialog
      {...props}
      className={cx(
        'relative max-h-[inherit] w-full overflow-y-auto outline-hidden',
        className
      )}
    />
  );
}
