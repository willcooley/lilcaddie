/**
 * What the pages mean by an icon: a component that draws one and takes a
 * class, as every icon of `lucide-react` does.
 */
import type {ComponentType} from 'react';

export interface IconProps {
  readonly className?: string;
  readonly 'aria-hidden'?: boolean;
}

export type IconComponent = ComponentType<IconProps>;
