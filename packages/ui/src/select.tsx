/**
 * A choice of one out of a list that opens below it.
 *
 * Ported from shadcn/ui (MIT, see LICENSE-shadcn-ui.txt): `select`, Base UI
 * edition.
 */
import {Select as SelectPrimitive} from '@base-ui/react/select';
import {CheckIcon, ChevronDownIcon} from 'lucide-react';
import {useState, type ReactElement} from 'react';

import {cx} from './cx.js';

export const SELECT_SIZES = ['default', 'lg', 'sm'] as const;
export type SelectSize = (typeof SELECT_SIZES)[number];

export interface SelectChoice<Value extends string> {
  readonly value: Value;
  readonly label: string;
}

export interface SelectProps<Value extends string> {
  readonly choices: ReadonlyArray<SelectChoice<Value>>;
  readonly value: Value;
  /** Told of a choice other than the one held. */
  readonly onChoose: (value: Value) => void;
  /** The id of the button that opens the list, for its label to name. */
  readonly id?: string;
  readonly name?: string;
  readonly required?: boolean;
  readonly size?: SelectSize;
  readonly className?: string;
  readonly 'aria-label'?: string;
  readonly 'aria-describedby'?: string | undefined;
  /** Says that a choice is not taken now, and leaves the button the focus. */
  readonly 'aria-disabled'?: true | undefined;
}

/**
 * Where the list is drawn. In a page, its main part, as a menu is. In a dialog,
 * beside the dialog: the main part is out of reach while one is open.
 */
function listPlaceFor(button: HTMLElement | null): HTMLElement | undefined {
  return button?.closest('main') ?? undefined;
}

export function Select<Value extends string>({
  choices,
  value,
  onChoose,
  id,
  name,
  required,
  size = 'default',
  className,
  ...described
}: SelectProps<Value>): ReactElement {
  const [button, setButton] = useState<HTMLElement | null>(null);
  return (
    <SelectPrimitive.Root
      {...(id === undefined ? {} : {id})}
      {...(name === undefined ? {} : {name})}
      {...(required === undefined ? {} : {required})}
      items={choices}
      value={value}
      onValueChange={chosen => {
        if (chosen !== null) onChoose(chosen);
      }}
    >
      <SelectPrimitive.Trigger
        ref={setButton}
        data-slot="select-trigger"
        data-size={size}
        className={cx(
          'flex h-8 w-fit min-w-0 cursor-pointer items-center justify-between gap-2 rounded-lg border border-input bg-card py-1 pr-2.5 pl-2.5 text-left text-sm text-foreground transition-colors outline-none select-none hover:bg-secondary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-[size=lg]:h-9.5 data-[size=lg]:rounded-xl data-[size=sm]:h-7 data-[size=sm]:rounded-md data-[size=sm]:py-0.5',
          className
        )}
        {...described}
      >
        <SelectPrimitive.Value className="min-w-0 truncate" />
        <SelectPrimitive.Icon className="shrink-0 text-muted-foreground">
          <ChevronDownIcon className="size-4" aria-hidden />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal container={listPlaceFor(button)}>
        <SelectPrimitive.Positioner
          // Fixed, so that the part it is drawn in, which scrolls, does not cut it off.
          positionMethod="fixed"
          alignItemWithTrigger={false}
          sideOffset={4}
          className="isolate z-50 outline-none"
        >
          <SelectPrimitive.Popup
            data-slot="select-content"
            className="max-h-[min(20rem,var(--available-height))] max-w-(--available-width) min-w-(--anchor-width) origin-(--transform-origin) overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-border duration-100 outline-none data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95"
          >
            {choices.map(choice => (
              <SelectPrimitive.Item
                key={choice.value}
                value={choice.value}
                data-slot="select-item"
                className="relative flex min-h-8 cursor-default items-center gap-2 rounded-md py-1.5 pr-8 pl-2 text-sm outline-none select-none data-highlighted:bg-secondary data-highlighted:text-foreground"
              >
                <SelectPrimitive.ItemText className="min-w-0 break-words">
                  {choice.label}
                </SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator className="absolute right-2 text-primary">
                  <CheckIcon className="size-4" aria-hidden />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
