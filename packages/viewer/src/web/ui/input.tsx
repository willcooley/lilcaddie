/**
 * A one-line text field with its label and hint.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `components/base/input/input.tsx`, `label.tsx` and `hint-text.tsx`.
 */
import {Eye, EyeOff, HelpCircle, InfoCircle} from '@untitledui/icons';
import {useState, type ReactElement, type ReactNode} from 'react';
import {
  Button as AriaButton,
  Group as AriaGroup,
  Input as AriaInput,
  Label as AriaLabel,
  Text as AriaText,
  TextField as AriaTextField,
  type LabelProps as AriaLabelProps,
  type TextFieldProps as AriaTextFieldProps,
  type TextProps as AriaTextProps,
} from 'react-aria-components';

import {cx} from './cx.js';
import {renderIcon, type IconComponent} from './icon.js';
import {Tooltip, TooltipTrigger} from './tooltip.js';

export interface LabelProps extends AriaLabelProps {
  /** The label text. */
  readonly children: ReactNode;
  /**
   * Whether the required asterisk is in the error colour. Left undefined, it
   * follows the invalid state of the field around it.
   */
  readonly isInvalid?: boolean;
  /**
   * Whether the required asterisk shows. Left undefined, it shows when the
   * field around it is required.
   */
  readonly isRequired?: boolean;
  /** Text for a help tooltip; setting it adds a help icon after the label. */
  readonly tooltip?: string;
  /** Supporting text under the tooltip's title. */
  readonly tooltipDescription?: string;
}

/** The label of a form field, with its required mark and optional help. */
export function Label({
  isInvalid,
  isRequired,
  tooltip,
  tooltipDescription,
  className,
  children,
  ...props
}: LabelProps): ReactElement {
  return (
    <AriaLabel
      // Lets a caller hide the label with CSS: `lg:**:data-label:hidden`.
      data-label="true"
      {...props}
      className={cx(
        'flex cursor-default items-center gap-0.5 text-sm font-medium text-secondary',
        className
      )}
    >
      {children}

      <span
        className={cx(
          'hidden text-brand-tertiary',
          isRequired && 'block',
          isRequired === undefined && 'group-required:block',

          isInvalid && 'text-error-primary',
          isInvalid === undefined && 'group-invalid:text-error-primary'
        )}
      >
        *
      </span>

      {tooltip && (
        <Tooltip
          title={tooltip}
          description={tooltipDescription}
          placement="top"
        >
          <TooltipTrigger
            // A field passes its trigger props to every button inside it;
            // `slot={null}` keeps the help icon out of that.
            slot={null}
            // The help stays available when the field is disabled.
            isDisabled={false}
            className="cursor-pointer text-fg-quaternary transition duration-200 hover:text-fg-quaternary_hover focus:text-fg-quaternary_hover"
          >
            <HelpCircle className="size-4" />
          </TooltipTrigger>
        </Tooltip>
      )}
    </AriaLabel>
  );
}

/** The sizes hint text comes in. */
export const HINT_TEXT_SIZES = ['sm', 'md'] as const;
/** One of the sizes hint text comes in. */
export type HintTextSize = (typeof HINT_TEXT_SIZES)[number];

export interface HintTextProps extends AriaTextProps {
  /** Says the text is an error message, and colours it so. */
  readonly isInvalid?: boolean;
  /** Default `md`; `sm` is one step smaller. */
  readonly size?: HintTextSize;
  /** The help text, or the error message when `isInvalid`. */
  readonly children: ReactNode;
}

/**
 * The line under a form field. Inside a react-aria field it is announced as
 * the field's description, or as its error message when `isInvalid`.
 */
export function HintText({
  isInvalid = false,
  className,
  size = 'md',
  ...props
}: HintTextProps): ReactElement {
  return (
    <AriaText
      {...props}
      slot={isInvalid ? 'errorMessage' : 'description'}
      className={cx(
        'text-sm text-tertiary',

        // Size
        size === 'sm' && 'text-xs',
        'in-data-[input-size=sm]:text-xs',

        // Invalid state
        isInvalid && 'text-error-primary',
        'group-invalid:text-error-primary',

        className
      )}
    />
  );
}

/** The sizes an `Input` comes in. */
export const INPUT_SIZES = ['sm', 'md'] as const;
/** One of the sizes an `Input` comes in. */
export type InputSize = (typeof INPUT_SIZES)[number];

interface InputSizeClasses {
  readonly root: string;
  readonly withLeadingIcon: string;
  readonly iconLeading: string;
  readonly iconTrailing: string;
  readonly shortcut: string;
}

const SIZES: Readonly<Record<InputSize, InputSizeClasses>> = {
  sm: {
    root: 'px-3 py-2 text-sm',
    withLeadingIcon: 'pl-9',
    iconLeading: 'left-3 size-4 stroke-[2.25px]',
    iconTrailing: 'right-3',
    shortcut: 'pr-1.5',
  },
  md: {
    root: 'px-3 py-2 text-md',
    withLeadingIcon: 'pl-10',
    iconLeading: 'left-3 size-5',
    iconTrailing: 'right-3',
    shortcut: 'pr-2',
  },
};

/**
 * The props of `Input`. Besides those written here it takes every react-aria
 * `TextField` prop, of which the ones most used are `value`, `defaultValue`,
 * `onChange(value: string)`, `type`, `name`, `aria-label`, `autoFocus`,
 * `isDisabled`, `isReadOnly`, `isRequired` and `isInvalid`.
 */
export interface InputProps extends Omit<
  AriaTextFieldProps,
  'children' | 'className' | 'style'
> {
  /** Text shown above the field, and its accessible name. */
  readonly label?: string;
  /** Help under the field; the error message when `isInvalid`. */
  readonly hint?: ReactNode;
  /** Also the accessible name when there is neither `label` nor `aria-label`. */
  readonly placeholder?: string;
  /** An icon component drawn inside the field, before the text. */
  readonly icon?: IconComponent;
  /** Default `md`. */
  readonly size?: InputSize;
  /**
   * A keyboard shortcut shown at the end of the field on wide screens: the
   * string given, or "⌘K" for `true`. Showing it does not bind the key.
   */
  readonly shortcut?: string | boolean;
  /** Classes for the whole field: label, box and hint. */
  readonly className?: string;
  /** Classes for the box drawn around the input. */
  readonly wrapperClassName?: string;
  /** Classes for the `<input>` itself. */
  readonly inputClassName?: string;
}

/**
 * A labelled one-line text field on react-aria's `TextField`. A field of
 * `type="password"` gets a button that shows and hides what was typed.
 */
export function Input({
  size = 'md',
  placeholder,
  icon,
  label,
  hint,
  shortcut = false,
  className,
  wrapperClassName,
  inputClassName,
  type = 'text',
  ...props
}: InputProps): ReactElement {
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const isPassword = type === 'password';
  const hasHint = hint != null && hint !== false && hint !== '';

  return (
    <AriaTextField
      aria-label={label === undefined ? placeholder : undefined}
      {...props}
      data-input-wrapper
      data-input-size={size}
      className={cx(
        'group flex h-max w-full flex-col items-start justify-start gap-1.5',
        className
      )}
    >
      {({isRequired, isInvalid}) => (
        <>
          {label && (
            <Label isRequired={isRequired} isInvalid={isInvalid}>
              {label}
            </Label>
          )}

          <AriaGroup
            className={({
              isFocusWithin,
              isDisabled,
              isInvalid: isGroupInvalid,
            }) =>
              cx(
                'group/input relative flex w-full flex-row place-content-center place-items-center rounded-lg bg-primary shadow-xs ring-1 ring-primary transition-shadow duration-100 ease-linear ring-inset',

                isFocusWithin && !isDisabled && 'ring-2 ring-brand',

                // Disabled state styles
                isDisabled && 'cursor-not-allowed opacity-50',
                'group-disabled:cursor-not-allowed group-disabled:opacity-50',

                // Invalid state styles
                isGroupInvalid && 'ring-error_subtle',
                'group-invalid:ring-error_subtle',

                // Invalid state with focus-within styles
                isGroupInvalid && isFocusWithin && 'ring-2 ring-error',
                isFocusWithin &&
                  'group-invalid:ring-2 group-invalid:ring-error',

                wrapperClassName
              )
            }
          >
            {renderIcon(icon, {
              'aria-hidden': true,
              className: cx(
                'pointer-events-none absolute text-fg-quaternary',
                SIZES[size].iconLeading
              ),
            })}

            <AriaInput
              type={isPassword && isPasswordVisible ? 'text' : type}
              placeholder={placeholder}
              className={cx(
                'm-0 w-full bg-transparent text-primary ring-0 outline-hidden placeholder:text-placeholder autofill:rounded-lg autofill:text-primary disabled:cursor-not-allowed',
                SIZES[size].root,
                icon !== undefined && SIZES[size].withLeadingIcon,
                isInvalid && 'pr-9',
                inputClassName
              )}
            />

            {!isPassword && (
              <InfoCircle
                aria-hidden="true"
                className={cx(
                  'pointer-events-none absolute hidden size-4 stroke-[2.25px] text-fg-error-secondary group-invalid/input:block',
                  SIZES[size].iconTrailing
                )}
              />
            )}

            {isPassword && (
              <AriaButton
                aria-label="Toggle password visibility"
                onPress={() => {
                  setIsPasswordVisible(visible => !visible);
                }}
                className={cx(
                  'absolute flex cursor-pointer items-center justify-center text-fg-quaternary transition duration-100 ease-linear hover:text-fg-quaternary_hover focus:text-fg-quaternary_hover focus:outline-hidden',
                  SIZES[size].iconTrailing
                )}
              >
                {isPasswordVisible ? (
                  <EyeOff className="size-4 stroke-[2.25px]" />
                ) : (
                  <Eye className="size-4 stroke-[2.25px]" />
                )}
              </AriaButton>
            )}

            {shortcut !== false && shortcut !== '' && (
              <div
                className={cx(
                  'pointer-events-none absolute inset-y-0.5 right-0.5 z-10 hidden items-center rounded-r-[inherit] bg-linear-to-r from-transparent to-bg-primary to-40% pl-8 md:flex',
                  SIZES[size].shortcut
                )}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none rounded px-1 py-px text-xs font-medium text-quaternary ring-1 ring-secondary select-none ring-inset"
                >
                  {typeof shortcut === 'string' ? shortcut : '⌘K'}
                </span>
              </div>
            )}
          </AriaGroup>

          {hasHint && <HintText isInvalid={isInvalid}>{hint}</HintText>}
        </>
      )}
    </AriaTextField>
  );
}
