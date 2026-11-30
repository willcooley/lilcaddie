/**
 * How the ported components accept an icon: as a component they render with
 * their own classes, or as an element the caller has already rendered.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `utils/is-react-component.ts`, re-expressed without `any`.
 */
import {
  createElement,
  isValidElement,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';

/** What a component here passes to an icon component it renders. */
export interface IconProps {
  readonly className?: string;
  readonly 'aria-hidden'?: boolean;
  /** Marks the icon so the parent's `*:data-icon:` classes reach it. */
  readonly 'data-icon'?: string | boolean;
}

/** An icon component, such as any export of `@untitledui/icons`. */
export type IconComponent = ComponentType<IconProps>;

/** An icon component, or an element that is already rendered. */
export type IconSource = IconComponent | ReactElement;

/**
 * Renders an icon given either way: a component gets `props`, an element is
 * returned as it is, and no icon renders nothing.
 */
export function renderIcon(
  icon: IconSource | undefined,
  props: IconProps = {}
): ReactNode {
  if (icon === undefined) return null;
  if (isValidElement(icon)) return icon;
  return createElement(icon, props);
}
