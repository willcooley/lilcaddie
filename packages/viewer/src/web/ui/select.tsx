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

export const NATIVE_SELECT_SIZES = ['sm', 'md', 'lg'] as const;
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

export interface NativeSelectOption {
  readonly label: string;
  readonly value: string;
  readonly disabled?: boolean;
}

export interface NativeSelectProps {
  readonly label?: string;
  readonly hint?: string;
  readonly options: readonly NativeSelectOption[];
  readonly value?: string;
  readonly onChange?: (value: string) => void;
  readonly size?: NativeSelectSize;
  readonly isDisabled?: boolean;
  readonly name?: string;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly selectClassName?: string;
}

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
