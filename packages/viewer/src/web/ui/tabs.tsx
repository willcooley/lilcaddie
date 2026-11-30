/**
 * Tabs: a row of tabs and the panel each one shows.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `components/application/tabs/tabs.tsx`.
 */
import {
  createContext,
  useContext,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  Tab as AriaTab,
  TabList as AriaTabList,
  TabPanel as AriaTabPanel,
  Tabs as AriaTabs,
  TabsContext,
  composeRenderProps,
  useSlottedContext,
  type TabListProps as AriaTabListProps,
  type TabPanelProps as AriaTabPanelProps,
  type TabProps as AriaTabProps,
  type TabRenderProps as AriaTabRenderProps,
  type TabsProps as AriaTabsProps,
} from 'react-aria-components';

import {Badge} from './badge.js';
import {cx} from './cx.js';
import {renderIcon, type IconSource} from './icon.js';

/** The looks a tab list comes in. */
export const TAB_TYPES = [
  'button-brand',
  'button-gray',
  'button-border',
  'button-minimal',
  'underline',
] as const;
/** One of the looks a tab list comes in. */
export type TabType = (typeof TAB_TYPES)[number];

/** The sizes a tab list comes in. */
export const TAB_SIZES = ['sm', 'md'] as const;
/** One of the sizes a tab list comes in. */
export type TabSize = (typeof TAB_SIZES)[number];

/** The classes of one tab, by the list's look and the tab's state. */
function tabStateClass(
  type: TabType,
  {isFocusVisible, isSelected, isHovered}: AriaTabRenderProps
): string {
  const isActive = isSelected || isHovered;
  switch (type) {
    case 'button-brand':
      return cx(
        'outline-focus-ring *:data-icon:text-fg-quaternary',
        isFocusVisible && 'outline-2 -outline-offset-2',
        isActive &&
          'bg-brand-primary_alt text-brand-secondary *:data-icon:text-fg-brand-secondary_hover'
      );
    case 'button-gray':
      return cx(
        'outline-focus-ring *:data-icon:text-fg-quaternary',
        isFocusVisible && 'outline-2 -outline-offset-2',
        isActive &&
          'bg-primary_hover text-secondary *:data-icon:text-fg-secondary_hover'
      );
    case 'button-border':
      return cx(
        'outline-focus-ring *:data-icon:text-fg-quaternary',
        isFocusVisible && 'outline-2 -outline-offset-2',
        isActive &&
          'bg-primary_alt text-secondary shadow-sm *:data-icon:text-fg-secondary_hover'
      );
    case 'button-minimal':
      return cx(
        'rounded-lg outline-focus-ring *:data-icon:text-fg-quaternary',
        isFocusVisible && 'outline-2 -outline-offset-2',
        isActive &&
          'bg-primary_alt text-secondary shadow-xs ring-1 ring-primary ring-inset *:data-icon:text-fg-secondary_hover'
      );
    case 'underline':
      return cx(
        'rounded-none border-b-2 border-transparent outline-focus-ring *:data-icon:text-fg-quaternary',
        isFocusVisible && 'outline-2 -outline-offset-2',
        isActive &&
          'border-fg-brand-primary_alt text-brand-secondary *:data-icon:text-fg-brand-secondary_hover'
      );
  }
}

const SIZES: Readonly<
  Record<TabSize, Readonly<Record<TabType | 'base', string>>>
> = {
  sm: {
    base: 'text-sm font-semibold gap-1 *:data-icon:size-4',
    'button-brand': 'py-2 px-2.5',
    'button-gray': 'py-2 px-2.5',
    'button-border': 'py-2 px-2.5',
    'button-minimal': 'py-2 px-2.5',
    underline: 'px-0.5 pb-2.5 pt-0',
  },
  md: {
    base: 'text-md font-semibold gap-1.5 *:data-icon:size-5',
    'button-brand': 'py-2.5 px-2.5',
    'button-gray': 'py-2.5 px-2.5',
    'button-border': 'py-2.5 px-2.5',
    'button-minimal': 'py-2.5 px-2.5',
    underline: 'px-0.5 pb-2.5 pt-0',
  },
};

/** The classes of the list itself, by its look. */
function listClass(type: TabType, size: TabSize, fullWidth: boolean): string {
  switch (type) {
    case 'button-brand':
    case 'button-gray':
      return 'gap-1';
    case 'button-border':
      return cx(
        'gap-1 rounded-[10px] bg-secondary_alt p-1 ring-1 ring-secondary ring-inset',
        size === 'md' && 'rounded-xl p-1.5'
      );
    case 'button-minimal':
      return 'gap-0.5 rounded-lg bg-secondary_alt ring-1 ring-inset ring-secondary';
    case 'underline':
      return cx('gap-3', fullWidth && 'w-full gap-4');
  }
}

interface TabListContextValue {
  readonly size: TabSize;
  readonly type: TabType;
  readonly fullWidth: boolean;
}

const TAB_LIST_CONTEXT = createContext<TabListContextValue>({
  size: 'sm',
  type: 'button-brand',
  fullWidth: false,
});

export interface TabProps extends Omit<
  AriaTabProps,
  'children' | 'className' | 'style'
> {
  /** The tab's text, used when there are no `children`. */
  readonly label?: ReactNode;
  /** The tab's content; takes the place of `label`. */
  readonly children?: ReactNode;
  /** An icon before the text: a component taking `className`, or an element. */
  readonly icon?: IconSource;
  /** A count shown after the text, on screens `md` and wider. */
  readonly badge?: number | string;
  readonly className?: string;
}

/**
 * One tab. Its `id` is the key that `Tabs` selects by and that the matching
 * `TabPanel` carries. It takes its look from the `TabList` around it.
 */
export function Tab({
  label,
  children,
  badge,
  icon,
  className,
  ...otherProps
}: TabProps): ReactElement {
  const {size, type, fullWidth} = useContext(TAB_LIST_CONTEXT);
  const showPillColorBadge = type === 'underline' || type === 'button-brand';

  return (
    <AriaTab
      {...otherProps}
      className={state =>
        cx(
          'z-10 flex h-max cursor-pointer items-center justify-center gap-2 rounded-md whitespace-nowrap text-quaternary transition duration-100 ease-linear',
          'group-orientation-vertical:justify-start',
          fullWidth && 'w-full flex-1',
          SIZES[size].base,
          SIZES[size][type],
          tabStateClass(type, state),
          className
        )
      }
    >
      {state => (
        <>
          {renderIcon(icon, {
            'data-icon': true,
            className: 'transition-inherit-all',
          })}

          <span className="flex items-center gap-1.5 px-0.5">
            {children ?? label}

            {badge !== undefined && (
              <Badge
                size="sm"
                type={showPillColorBadge ? 'pill-color' : 'badge-modern'}
                color={
                  showPillColorBadge && (state.isHovered || state.isSelected)
                    ? 'brand'
                    : 'gray'
                }
                className={cx(
                  'hidden transition-inherit-all md:flex',
                  size === 'sm' && '-my-px'
                )}
              >
                {badge}
              </Badge>
            )}
          </span>
        </>
      )}
    </AriaTab>
  );
}

/** One entry of `TabList`'s `items`: the props of a `Tab`, with its key. */
export interface TabItem extends TabProps {
  readonly id: string | number;
}

export interface TabListProps extends Omit<
  AriaTabListProps<TabItem>,
  'items' | 'children' | 'className' | 'style'
> {
  /** Default `sm`. */
  readonly size?: TabSize;
  /** Default `button-brand`. */
  readonly type?: TabType;
  /** The tabs, as data. Each is rendered as a `Tab` unless `children` is given. */
  readonly items?: readonly TabItem[];
  /** Whether the tabs share the full width equally. */
  readonly fullWidth?: boolean;
  /** `Tab` elements, or a function rendering one for each of `items`. */
  readonly children?: ReactNode | ((item: TabItem) => ReactElement);
  readonly className?: string;
}

/** The row of tabs. It goes inside `Tabs`, before the panels. */
export function TabList({
  size = 'sm',
  type = 'button-brand',
  fullWidth = false,
  items,
  className,
  children,
  ...otherProps
}: TabListProps): ReactElement {
  const orientation =
    useSlottedContext(TabsContext)?.orientation ?? 'horizontal';

  return (
    <TAB_LIST_CONTEXT.Provider value={{size, type, fullWidth}}>
      <AriaTabList
        {...otherProps}
        items={items}
        className={cx(
          'group flex',
          listClass(type, size, fullWidth),
          orientation === 'vertical' && 'w-max flex-col',
          // Only horizontal underline tabs have the rule under them.
          orientation === 'horizontal' &&
            type === 'underline' &&
            'relative before:absolute before:inset-x-0 before:bottom-0 before:h-px before:bg-border-secondary',
          className
        )}
      >
        {children ??
          (items === undefined
            ? undefined
            : (item: TabItem) => <Tab {...item} />)}
      </AriaTabList>
    </TAB_LIST_CONTEXT.Provider>
  );
}

/**
 * The content one tab shows. Its `id` is the `id` of its `Tab`. It takes
 * every react-aria `TabPanel` prop.
 */
export function TabPanel({
  className,
  ...props
}: AriaTabPanelProps): ReactElement {
  return (
    <AriaTabPanel
      {...props}
      className={composeRenderProps(className, value =>
        cx(
          'outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2',
          value
        )
      )}
    />
  );
}

/**
 * The root: holds a `TabList` and its `TabPanel`s and tracks which tab is
 * selected (`selectedKey` / `onSelectionChange`, or `defaultSelectedKey`).
 * Arrow keys move focus only; Enter or Space selects. It takes every
 * react-aria `Tabs` prop.
 */
export function Tabs({className, ...props}: AriaTabsProps): ReactElement {
  return (
    <AriaTabs
      keyboardActivation="manual"
      {...props}
      className={composeRenderProps(className, value =>
        cx('flex w-full flex-col', value)
      )}
    />
  );
}
