/**
 * Tabs: a row of tabs and the panel each one shows. A tab is chosen with
 * Enter or Space, not by moving focus onto it.
 *
 * Ported from shadcn/ui (MIT, see LICENSE-shadcn-ui.txt): `tabs`, Base UI
 * edition.
 */
import {Tabs as TabsPrimitive} from '@base-ui/react/tabs';
import type {ReactElement} from 'react';

import {cx} from './cx.js';

export interface TabsProps extends Omit<TabsPrimitive.Root.Props, 'className'> {
  readonly className?: string;
}

export function Tabs({className, ...props}: TabsProps): ReactElement {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cx('group/tabs flex flex-col gap-2', className)}
      {...props}
    />
  );
}

export interface TabsListProps extends Omit<
  TabsPrimitive.List.Props,
  'className'
> {
  readonly className?: string;
}

export function TabsList({className, ...props}: TabsListProps): ReactElement {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      activateOnFocus={false}
      className={cx(
        'group/tabs-list inline-flex h-9 w-fit items-center justify-center gap-0.5 rounded-lg bg-secondary p-[3px] text-muted-foreground',
        className
      )}
      {...props}
    />
  );
}

export interface TabsTriggerProps extends Omit<
  TabsPrimitive.Tab.Props,
  'className'
> {
  readonly className?: string;
}

export function TabsTrigger({
  className,
  ...props
}: TabsTriggerProps): ReactElement {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cx(
        "relative inline-flex h-[calc(100%-1px)] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-transparent px-2.5 py-0.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-all hover:text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-active:bg-card data-active:text-foreground data-active:shadow-sm [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    />
  );
}

export interface TabsContentProps extends Omit<
  TabsPrimitive.Panel.Props,
  'className'
> {
  readonly className?: string;
}

export function TabsContent({
  className,
  ...props
}: TabsContentProps): ReactElement {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cx('flex-1 text-sm outline-none', className)}
      {...props}
    />
  );
}
