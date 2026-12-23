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

function controlLabelled(within: ParentNode, name: string): HTMLElement | null {
  const label = [...within.querySelectorAll('label')].find(
    candidate => textOf(candidate) === name
  );
  if (label === undefined) throw new Error(`No field is labelled "${name}".`);
  return label.control;
}

/** The field within `within` whose label says `name`. */
export function fieldLabelled(
  within: ParentNode,
  name: string
): HTMLInputElement {
  const found = controlLabelled(within, name);
  if (!(found instanceof HTMLInputElement)) {
    throw new Error(`The label "${name}" names no field.`);
  }
  return found;
}

/** Types `text` in `field`, in place of what it held, so that React hears of it. */
export function typeIn(
  field: HTMLInputElement | HTMLTextAreaElement,
  text: string
): void {
  const kind =
    field instanceof HTMLInputElement ? HTMLInputElement : HTMLTextAreaElement;
  // React keeps the value it drew on the element itself, over the browser's own setter.
  Object.getOwnPropertyDescriptor(kind.prototype, 'value')?.set?.call(
    field,
    text
  );
  field.dispatchEvent(new Event('input', {bubbles: true}));
}

/** Types `text` in the field within `within` whose label says `name`, in place of what it held. Run it inside `done`. */
export function typeInto(within: ParentNode, name: string, text: string): void {
  const control = controlLabelled(within, name);
  typeIn(
    control instanceof HTMLTextAreaElement
      ? control
      : fieldLabelled(within, name),
    text
  );
}

/** Every button within `within` that does something: a chooser, a button too, is none of them. */
export const pressableIn = (within: ParentNode): HTMLButtonElement[] => [
  ...within.querySelectorAll<HTMLButtonElement>('button:not([role=combobox])'),
];

/** The first button within `within` that shows `label`. */
export function buttonSaying(
  within: ParentNode,
  label: string
): HTMLButtonElement {
  const found = pressableIn(within).find(
    candidate => textOf(candidate) === label
  );
  if (found === undefined) throw new Error(`No button says "${label}".`);
  return found;
}

/** Everything within `within` that a keyboard has to reach; the field a chooser sends its choice in is hidden from everybody. */
export const controlsIn = (within: ParentNode): HTMLElement[] => [
  ...within.querySelectorAll<HTMLElement>(
    'a, button, input:not([aria-hidden=true]), select, textarea, [role=button], [tabindex]:not([aria-hidden=true])'
  ),
];
