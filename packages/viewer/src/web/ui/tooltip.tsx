/**
 * A tooltip shown on hover or focus of its trigger.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `components/base/tooltip/tooltip.tsx`.
 */
import type {ReactElement, ReactNode} from 'react';
import {
  Button as AriaButton,
  OverlayArrow as AriaOverlayArrow,
  Tooltip as AriaTooltip,
  TooltipTrigger as AriaTooltipTrigger,
  composeRenderProps,
  type ButtonProps as AriaButtonProps,
  type TooltipProps as AriaTooltipProps,
  type TooltipTriggerComponentProps as AriaTooltipTriggerComponentProps,
} from 'react-aria-components';

import {cx} from './cx.js';

/** Where a tooltip may sit relative to its trigger. */
export type TooltipPlacement = NonNullable<AriaTooltipProps['placement']>;

export interface TooltipProps
  extends
    AriaTooltipTriggerComponentProps,
    Omit<AriaTooltipProps, 'children' | 'className' | 'style'> {
  /** The tooltip's text. */
  readonly title: ReactNode;
  /** Supporting text under the title. */
  readonly description?: ReactNode;
  /** Whether to draw an arrow pointing at the trigger. Default false. */
  readonly arrow?: boolean;
}

const LEFT_PLACEMENTS: readonly string[] = [
  'top left',
  'top end',
  'bottom left',
  'bottom end',
];
const RIGHT_PLACEMENTS: readonly string[] = [
  'top right',
  'top start',
  'bottom right',
  'bottom start',
];

/** The cross offset that visually balances a tooltip placed at a corner. */
function balancedCrossOffset(placement: TooltipPlacement): number {
  if (LEFT_PLACEMENTS.includes(placement)) return -12;
  if (RIGHT_PLACEMENTS.includes(placement)) return 12;
  return 0;
}

/**
 * Wraps one focusable child (a react-aria button or link, or
 * `TooltipTrigger`) and shows `title` beside it on hover or focus.
 */
export function Tooltip({
  title,
  description,
  children,
  arrow = false,
  delay = 300,
  closeDelay = 0,
  trigger,
  isDisabled,
  isOpen,
  defaultOpen,
  offset = 6,
  crossOffset,
  placement = 'top',
  onOpenChange,
  ...tooltipProps
}: TooltipProps): ReactElement {
  const hasDescription = description != null && description !== false;
  return (
    <AriaTooltipTrigger
      {...{
        trigger,
        delay,
        closeDelay,
        isDisabled,
        isOpen,
        defaultOpen,
        onOpenChange,
      }}
    >
      {children}

      <AriaTooltip
        {...tooltipProps}
        offset={offset}
        placement={placement}
        crossOffset={crossOffset ?? balancedCrossOffset(placement)}
        className={({isEntering, isExiting}) =>
          cx(
            isEntering && 'ease-out animate-in',
            isExiting && 'ease-in animate-out'
          )
        }
      >
        {({isEntering, isExiting}) => (
          <div
            className={cx(
              'z-50 flex max-w-xs origin-(--trigger-anchor-point) flex-col items-start gap-1 rounded-lg bg-primary-solid px-3 shadow-lg will-change-transform',
              hasDescription ? 'py-3' : 'py-2',

              isEntering &&
                'ease-out animate-in fade-in zoom-in-95 in-placement-left:slide-in-from-right-0.5 in-placement-right:slide-in-from-left-0.5 in-placement-top:slide-in-from-bottom-0.5 in-placement-bottom:slide-in-from-top-0.5',
              isExiting &&
                'ease-in animate-out fade-out zoom-out-95 in-placement-left:slide-out-to-right-0.5 in-placement-right:slide-out-to-left-0.5 in-placement-top:slide-out-to-bottom-0.5 in-placement-bottom:slide-out-to-top-0.5'
            )}
          >
            <span className="text-xs font-semibold text-white">{title}</span>

            {hasDescription && (
              <span className="text-xs font-medium text-tooltip-supporting-text">
                {description}
              </span>
            )}

            {arrow && (
              <AriaOverlayArrow>
                <svg
                  viewBox="0 0 100 100"
                  className="size-2.5 fill-bg-primary-solid in-placement-left:-rotate-90 in-placement-right:rotate-90 in-placement-top:rotate-0 in-placement-bottom:rotate-180"
                >
                  <path d="M0,0 L35.858,35.858 Q50,50 64.142,35.858 L100,0 Z" />
                </svg>
              </AriaOverlayArrow>
            )}
          </div>
        )}
      </AriaTooltip>
    </AriaTooltipTrigger>
  );
}

/** The props of `TooltipTrigger`: those of a react-aria button. */
export type TooltipTriggerProps = AriaButtonProps;

/**
 * An unstyled button to put inside `Tooltip` when the thing the tooltip
 * explains is not itself focusable, such as a help icon.
 */
export function TooltipTrigger({
  children,
  className,
  ...buttonProps
}: TooltipTriggerProps): ReactElement {
  return (
    <AriaButton
      {...buttonProps}
      className={composeRenderProps(className, value =>
        cx('h-max w-max outline-hidden', value)
      )}
    >
      {children}
    </AriaButton>
  );
}
