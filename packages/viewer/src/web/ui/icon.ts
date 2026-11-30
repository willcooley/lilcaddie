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

export interface IconProps {
  readonly className?: string;
  readonly 'aria-hidden'?: boolean;
  readonly 'data-icon'?: string | boolean;
}

export type IconComponent = ComponentType<IconProps>;

export type IconSource = IconComponent | ReactElement;

export function renderIcon(
  icon: IconSource | undefined,
  props: IconProps = {}
): ReactNode {
  if (icon === undefined) return null;
  if (isValidElement(icon)) return icon;
  return createElement(icon, props);
}
