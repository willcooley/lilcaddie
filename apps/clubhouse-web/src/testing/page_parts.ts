/** What an element says, with one space wherever it breaks. */
export const textOf = (found: Element): string =>
  found.textContent.replace(/\s+/g, ' ').trim();

/** What each element that `selector` finds within `within` says, in order, without those that say nothing. */
export const textsOf = (within: ParentNode, selector: string): string[] =>
  [...within.querySelectorAll(selector)]
    .map(textOf)
    .filter(says => says !== '');

/** What the elements an attribute names by their ids, with spaces between them, say together. */
const textOfIds = (ids: string | null): string =>
  (ids ?? '')
    .split(/\s+/)
    .map(id => document.getElementById(id))
    .filter(found => found !== null)
    .map(textOf)
    .join(' ');

/** What a button is named to assistive technology: by its label where it has one, or else by what it shows. */
export function nameOf(button: HTMLButtonElement): string {
  const labelledBy = textOfIds(button.getAttribute('aria-labelledby'));
  if (labelledBy !== '') return labelledBy;
  return button.getAttribute('aria-label') ?? textOf(button);
}

/** What describes a field to assistive technology, beside its name. */
export const descriptionOf = (field: HTMLElement): string =>
  textOfIds(field.getAttribute('aria-describedby'));

/** The field within `within` whose label says `name`. */
export function fieldLabelled(
  within: ParentNode,
  name: string
): HTMLInputElement {
  const label = [...within.querySelectorAll('label')].find(
    candidate => textOf(candidate) === name
  );
  if (label === undefined) throw new Error(`No field is labelled "${name}".`);
  const found = label.control;
  if (!(found instanceof HTMLInputElement)) {
    throw new Error(`The label "${name}" names no field.`);
  }
  return found;
}

/** Types `text` in the field within `within` whose label says `name`, in place of what it held. */
export function typeInto(within: ParentNode, name: string, text: string): void {
  const field = fieldLabelled(within, name);
  field.value = text;
  field.dispatchEvent(new Event('input', {bubbles: true}));
}

/** The first button within `within` that shows `label`. */
export function buttonSaying(
  within: ParentNode,
  label: string
): HTMLButtonElement {
  const found = [...within.querySelectorAll('button')].find(
    candidate => textOf(candidate) === label
  );
  if (found === undefined) throw new Error(`No button says "${label}".`);
  return found;
}

/** Everything within `within` that a keyboard has to reach. */
export const controlsIn = (within: ParentNode): HTMLElement[] => [
  ...within.querySelectorAll<HTMLElement>(
    'a, button, input, select, textarea, [role=button], [tabindex]'
  ),
];
