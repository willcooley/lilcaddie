import type {MatInput} from '@angular/material/input';

/** Marks a field as invalid or not: Material does so by itself only where Angular's forms hold the field's value. */
export function markInvalid(
  field: MatInput | undefined,
  invalid: boolean
): void {
  if (field === undefined) return;
  field.errorState = invalid;
  field.stateChanges.next();
}
