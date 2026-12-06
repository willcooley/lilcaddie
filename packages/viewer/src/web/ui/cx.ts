/**
 * Joins class names, letting a later Tailwind class win over an earlier one
 * that sets the same thing.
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

export function cx(...classes: readonly ClassNameValue[]): string {
  return twMerge(...classes);
}
