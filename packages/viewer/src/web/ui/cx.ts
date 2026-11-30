/**
 * Class-name helpers for the ported Untitled UI components.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `utils/cx.ts`.
 */
import {extendTailwindMerge, type ClassNameValue} from 'tailwind-merge';

// Untitled UI's display sizes are font sizes; tailwind-merge has to be told,
// or it reads `text-display-xs` as a colour and keeps it beside `text-sm`.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: [
        'display-xs',
        'display-sm',
        'display-md',
        'display-lg',
        'display-xl',
        'display-2xl',
      ],
    },
  },
});

/** One nested level of a style map: class strings, by name. */
export type StyleMap = Readonly<
  Record<
    string,
    | string
    | number
    | Readonly<
        Record<
          string,
          string | number | Readonly<Record<string, string | number>>
        >
      >
  >
>;

/**
 * Joins class names into one string in which a later Tailwind class replaces
 * an earlier one that sets the same thing; falsy values are left out.
 */
export function cx(...classes: readonly ClassNameValue[]): string {
  return twMerge(...classes);
}

/**
 * Returns the style map it is given, unchanged. It exists so that Tailwind
 * tooling can find and sort the class strings inside the map.
 */
export function sortCx<T extends StyleMap>(classes: T): T {
  return classes;
}
