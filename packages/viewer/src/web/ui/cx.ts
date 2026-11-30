/**
 * Class-name helpers for the ported Untitled UI components.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `utils/cx.ts`.
 */
import {extendTailwindMerge, type ClassNameValue} from 'tailwind-merge';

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

export function cx(...classes: readonly ClassNameValue[]): string {
  return twMerge(...classes);
}

export function sortCx<T extends StyleMap>(classes: T): T {
  return classes;
}
