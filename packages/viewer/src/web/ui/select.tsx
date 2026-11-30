/**
 * A select drawn by the browser, in Untitled UI's styles.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `components/base/select/select-native.tsx`.
 */
import {ChevronDown} from '@untitledui/icons';
import {useId, type ReactElement} from 'react';

import {cx} from './cx.js';
import {HintText, Label} from './input.js';

/** The sizes a `NativeSelect` comes in. */
export const NATIVE_SELECT_SIZES = ['sm', 'md', 'lg'] as const;
/** One of the sizes a `NativeSelect` comes in. */
export type NativeSelectSize = (typeof NATIVE_SELECT_SIZES)[number];

const SIZES: Readonly<
  Record<NativeSelectSize, {readonly root: string; readonly icon: string}>
> = {
  sm: {
    root: 'py-2 pl-3 text-sm',
    icon: 'size-4 right-2.5 stroke-[2.25px]',
  },
  md: {
    root: 'py-2 pl-3 text-md',
    icon: 'size-4 stroke-[2.25px] right-3',
  },
  lg: {
    root: 'py-2.5 px-3.5 text-md',
    icon: 'size-5 right-3',
  },
};

/** One choice of a `NativeSelect`. */
export interface NativeSelectOption {
  /** What the person sees. */
  readonly label: string;
  /** What `onChange` is given. Unique among the options. */
  readonly value: string;
  readonly disabled?: boolean;
}

export interface NativeSelectProps {
  /** Text shown above the select, and its accessible name. */
  readonly label?: string;
  /** Help shown under the select. */
  readonly hint?: string;
  readonly options: readonly NativeSelectOption[];
  /** The `value` of the chosen option. */
  readonly value?: string;
  /** Called with the `value` of the option the person chose. */
  readonly onChange?: (value: string) => void;
  /** Default `md`. */
  readonly size?: NativeSelectSize;
  readonly isDisabled?: boolean;
  /** The form field name. */
  readonly name?: string;
  /** The accessible name when there is no `label`. */
  readonly 'aria-label'?: string;
  /** Classes for the wrapper around label, select and hint. */
  readonly className?: string;
  /** Classes for the `<select>` itself. */
  readonly selectClassName?: string;
}

/** A labelled `<select>`: the browser's own menu, styled to match `Input`. */
export function NativeSelect({
  label,
  hint,
  options,
  value,
  onChange,
  size = 'md',
  isDisabled = false,
  name,
  'aria-label': ariaLabel,
  className,
  selectClassName,
}: NativeSelectProps): ReactElement {
  const id = useId();
  const selectId = `select-native-${id}`;
  const hintId = `select-native-hint-${id}`;

  return (
    <div className={cx('w-full', className)}>
      {label && (
        <Label htmlFor={selectId} className="mb-1.5">
          {label}
        </Label>
      )}

      <div className="relative grid w-full items-center">
        <select
          id={selectId}
          name={name}
          value={value}
          disabled={isDisabled}
          aria-label={ariaLabel}
          aria-describedby={hint ? hintId : undefined}
          onChange={event => {
            onChange?.(event.target.value);
          }}
          className={cx(
            'appearance-none rounded-lg bg-primary font-medium text-primary shadow-xs ring-1 ring-primary outline-hidden transition duration-100 ease-linear ring-inset placeholder:text-fg-quaternary focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-50',
            SIZES[size].root,
            selectClassName
          )}
        >
          {options.map(option => (
            <option
              key={option.value}
              value={option.value}
              disabled={option.disabled}
            >
              {option.label}
            </option>
          ))}
        </select>

        <ChevronDown
          aria-hidden="true"
          className={cx(
            'pointer-events-none absolute text-fg-quaternary',
            SIZES[size].icon
          )}
        />
      </div>

      {hint && (
        <HintText className="mt-2" id={hintId}>
          {hint}
        </HintText>
      )}
    </div>
  );
}
