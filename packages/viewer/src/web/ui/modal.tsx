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

export {DialogTrigger} from 'react-aria-components';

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
          'pt-(--modal-pt) pb-(--modal-pb) [--modal-pb:clamp(16px,8vh,64px)] [--modal-pt:16px] sm:[--modal-pb:32px] sm:[--modal-pt:32px]',
          state.isEntering && 'duration-300 ease-out animate-in fade-in',
          state.isExiting && 'duration-200 ease-in animate-out fade-out',
          value
        )
      )}
    />
  );
}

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
          'max-h-[calc(var(--visual-viewport-height)-var(--modal-pt)-var(--modal-pb))]',
          state.isEntering && 'duration-300 ease-out animate-in zoom-in-95',
          state.isExiting && 'duration-200 ease-in animate-out zoom-out-95',
          value
        )
      )}
    />
  );
}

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
