/**
 * A menu a button opens: things to do, and links.
 *
 * Ported from shadcn/ui (MIT, see LICENSE-shadcn-ui.txt): `dropdown-menu`,
 * Base UI edition.
 */
import {Menu as MenuPrimitive} from '@base-ui/react/menu';
import type {ReactElement} from 'react';

import {cx} from './cx.js';

const ITEM =
  'relative flex min-h-8 cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-secondary data-highlighted:text-foreground [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0';

export function Menu(props: MenuPrimitive.Root.Props): ReactElement {
  return <MenuPrimitive.Root data-slot="menu" {...props} />;
}

/** The button that opens the menu: give the button to draw as `render`. */
export function MenuTrigger(props: MenuPrimitive.Trigger.Props): ReactElement {
  return <MenuPrimitive.Trigger data-slot="menu-trigger" {...props} />;
}

export interface MenuContentProps
  extends
    Omit<MenuPrimitive.Popup.Props, 'className'>,
    Pick<
      MenuPrimitive.Positioner.Props,
      'align' | 'alignOffset' | 'side' | 'sideOffset'
    > {
  readonly className?: string;
}

/** Where a menu is drawn: in the page's main part, since what stands in no landmark is passed over by who goes from one to the next. */
const mainPart = (): HTMLElement =>
  document.querySelector('main') ?? document.body;

export function MenuContent({
  align = 'start',
  alignOffset = 0,
  side = 'bottom',
  sideOffset = 4,
  className,
  ...props
}: MenuContentProps): ReactElement {
  return (
    <MenuPrimitive.Portal container={mainPart()}>
      <MenuPrimitive.Positioner
        // Fixed, so that the part it is drawn in, which scrolls, does not cut it off.
        positionMethod="fixed"
        className="isolate z-50 outline-none"
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
      >
        <MenuPrimitive.Popup
          data-slot="menu-content"
          className={cx(
            'max-h-(--available-height) min-w-44 origin-(--transform-origin) overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-border duration-100 outline-none data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95',
            className
          )}
          {...props}
        />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

export const MENU_ITEM_VARIANTS = ['default', 'destructive'] as const;
export type MenuItemVariant = (typeof MENU_ITEM_VARIANTS)[number];

export interface MenuItemProps extends Omit<
  MenuPrimitive.Item.Props,
  'className'
> {
  readonly className?: string;
  readonly variant?: MenuItemVariant;
}

export function MenuItem({
  className,
  variant = 'default',
  ...props
}: MenuItemProps): ReactElement {
  return (
    <MenuPrimitive.Item
      data-slot="menu-item"
      data-variant={variant}
      className={cx(
        ITEM,
        variant === 'destructive' &&
          'text-destructive data-highlighted:text-destructive',
        className
      )}
      {...props}
    />
  );
}

export interface MenuLinkItemProps extends Omit<
  MenuPrimitive.LinkItem.Props,
  'className'
> {
  readonly className?: string;
}

/** An item that goes to an address. */
export function MenuLinkItem({
  className,
  ...props
}: MenuLinkItemProps): ReactElement {
  return (
    <MenuPrimitive.LinkItem
      data-slot="menu-link-item"
      className={cx(ITEM, className)}
      {...props}
    />
  );
}
