/**
 * The application's navigation: a sidebar of links in sections, and the top
 * bar that opens it on a narrow screen.
 *
 * Ported from Untitled UI React (MIT, see LICENSE-untitled-ui.txt):
 * `components/application/app-navigation/base-components/nav-item.tsx`,
 * `nav-list.tsx` and `mobile-header.tsx`, and
 * `sidebar-navigation/sidebar-simple.tsx` (with the section subheading of
 * `sidebar-sections-subheadings.tsx`).
 */
import {X as CloseIcon, Menu02, Share04} from '@untitledui/icons';
import {Children, type ReactElement, type ReactNode} from 'react';
import {
  Button as AriaButton,
  Dialog as AriaDialog,
  DialogTrigger as AriaDialogTrigger,
  Link as AriaLink,
  Modal as AriaModal,
  ModalOverlay as AriaModalOverlay,
  type LinkProps as AriaLinkProps,
} from 'react-aria-components';

import {Badge} from './badge.js';
import {cx, sortCx} from './cx.js';
import {renderIcon, type IconComponent} from './icon.js';

const ITEM = sortCx({
  root: 'group relative flex max-h-9 w-full cursor-pointer items-center rounded-md bg-primary outline-focus-ring transition duration-100 ease-linear select-none hover:bg-primary_hover focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2',
  rootSelected: 'bg-secondary hover:bg-secondary_hover',
});

export interface NavItemProps extends Omit<
  AriaLinkProps,
  'children' | 'className' | 'style' | 'href'
> {
  /** Where the item goes. One starting with "http" opens in a new tab. */
  readonly href?: string;
  /** An icon component drawn before the label. */
  readonly icon?: IconComponent;
  /**
   * Shown after the label: a string or a number is put in a small gray
   * badge, anything else is shown as it is.
   */
  readonly badge?: ReactNode;
  /** Whether this is the page being shown. */
  readonly current?: boolean;
  /** Whether a long label is cut with an ellipsis. Default true. */
  readonly truncate?: boolean;
  /** The label. */
  readonly children?: ReactNode;
}

/**
 * One link of the navigation. It takes every react-aria `Link` prop besides
 * those written here, `onClick` and `onPress` among them.
 */
export function NavItem({
  href,
  icon,
  badge,
  current = false,
  truncate = true,
  isDisabled = false,
  children,
  ...linkProps
}: NavItemProps): ReactElement {
  const isExternal = href?.startsWith('http') ?? false;

  return (
    <AriaLink
      // Defaults a caller can override through the link props.
      target={isExternal ? '_blank' : '_self'}
      rel="noopener noreferrer"
      aria-current={current ? 'page' : undefined}
      {...linkProps}
      // Without an href a disabled link cannot be opened in a new tab.
      href={isDisabled ? undefined : href}
      isDisabled={isDisabled}
      className={cx(
        'group/item p-2',
        ITEM.root,
        current && ITEM.rootSelected,
        'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50'
      )}
    >
      {renderIcon(icon, {
        'aria-hidden': true,
        className: cx(
          'mr-2 size-5 shrink-0 text-fg-quaternary transition-inherit-all group-hover/item:text-fg-quaternary_hover',
          current && 'text-fg-quaternary_hover'
        ),
      })}

      <span
        className={cx(
          'flex-1 text-sm font-semibold text-secondary transition-inherit-all group-hover/item:text-secondary_hover',
          truncate && 'truncate',
          current && 'text-secondary_hover'
        )}
      >
        {children}
      </span>

      {isExternal && (
        <Share04
          aria-hidden="true"
          className="size-4 stroke-[2.5px] text-fg-quaternary"
        />
      )}

      {typeof badge === 'string' || typeof badge === 'number' ? (
        <Badge className="ml-3" color="gray" type="pill-color" size="sm">
          {badge}
        </Badge>
      ) : (
        badge
      )}
    </AriaLink>
  );
}

export interface NavSectionProps {
  /** The subheading above the items. Without it the section is a bare list. */
  readonly title?: string;
  /** The items: `NavItem`s. Each is put in its own list item. */
  readonly children?: ReactNode;
  readonly className?: string;
}

/** A group of navigation items, under a subheading when it has a `title`. */
export function NavSection({
  title,
  children,
  className,
}: NavSectionProps): ReactElement {
  return (
    <section className={className}>
      {title && (
        <div className="px-5 pb-1">
          <p className="text-xs font-bold text-quaternary uppercase">{title}</p>
        </div>
      )}
      <ul className="flex flex-col px-4 pb-5">
        {Children.map(children, child => (
          <li className="py-px">{child}</li>
        ))}
      </ul>
    </section>
  );
}

export interface SidebarProps {
  /** The top of the sidebar: a logo, a search field. */
  readonly header?: ReactNode;
  /** The navigation: `NavSection`s. */
  readonly children?: ReactNode;
  /** The bottom of the sidebar, pushed to the end of the column. */
  readonly footer?: ReactNode;
  /** Leaves out the rule along the sidebar's end edge. */
  readonly hideBorder?: boolean;
  /** The accessible name of the navigation. Default "Main". */
  readonly 'aria-label'?: string;
  readonly className?: string;
}

/**
 * The sidebar: a column as tall as its place and, from the `lg` breakpoint,
 * 280px wide (below it, as wide as its place, which is what the slide-over
 * of `MobileNavHeader` wants). It does not position itself.
 */
export function Sidebar({
  header,
  children,
  footer,
  hideBorder = false,
  'aria-label': ariaLabel = 'Main',
  className,
}: SidebarProps): ReactElement {
  return (
    <aside
      className={cx(
        'flex h-full w-full max-w-full flex-col justify-between overflow-auto bg-primary pt-4 lg:w-70 lg:pt-5',
        !hideBorder && 'border-secondary md:border-r',
        className
      )}
    >
      {header != null && (
        <div className="flex flex-col gap-5 px-4 lg:px-5">{header}</div>
      )}

      <nav aria-label={ariaLabel} className="mt-6 md:mt-5">
        {children}
      </nav>

      {footer != null && (
        <div className="mt-auto flex flex-col gap-3 px-4 py-4 lg:py-5">
          {footer}
        </div>
      )}
    </aside>
  );
}

export interface MobileNavHeaderProps {
  /** Shown at the start of the bar: a logo, the application's name. */
  readonly title?: ReactNode;
  /**
   * What the menu button opens, normally a `Sidebar`. A function is given
   * `close`, to call when one of its links is followed.
   */
  readonly children: ReactNode | ((close: () => void) => ReactNode);
  readonly className?: string;
}

/**
 * The bar across the top of a narrow screen (hidden from the `lg`
 * breakpoint up), with a menu button that opens its children as a
 * slide-over from the start edge.
 */
export function MobileNavHeader({
  title,
  children,
  className,
}: MobileNavHeaderProps): ReactElement {
  return (
    <AriaDialogTrigger>
      <header
        className={cx(
          'flex h-14 items-center justify-between border-b border-secondary bg-primary p-3 pl-4 lg:hidden',
          className
        )}
      >
        {title}

        <AriaButton
          aria-label="Expand navigation menu"
          className="group flex items-center justify-center rounded-lg bg-primary p-2 text-fg-secondary outline-focus-ring hover:bg-primary_hover hover:text-fg-secondary_hover focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <Menu02 className="size-6 transition duration-200 ease-in-out group-aria-expanded:opacity-0" />
          <CloseIcon className="absolute size-6 opacity-0 transition duration-200 ease-in-out group-aria-expanded:opacity-100" />
        </AriaButton>
      </header>

      <AriaModalOverlay
        isDismissable
        className={({isEntering, isExiting}) =>
          cx(
            'fixed inset-0 z-50 cursor-pointer bg-overlay/70 pr-16 backdrop-blur-md lg:hidden',
            isEntering && 'duration-300 ease-in-out animate-in fade-in',
            isExiting && 'duration-200 ease-in-out animate-out fade-out'
          )
        }
      >
        {({state}) => (
          <>
            <AriaButton
              aria-label="Close navigation menu"
              onPress={() => {
                state.close();
              }}
              className="fixed top-2.5 right-3 flex cursor-pointer items-center justify-center rounded-lg p-2 text-fg-white/70 outline-focus-ring hover:bg-white/10 hover:text-fg-white focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <CloseIcon className="size-6" />
            </AriaButton>

            <AriaModal className="w-full max-w-74 cursor-auto will-change-transform">
              <AriaDialog
                aria-label="Navigation menu"
                className="h-dvh outline-hidden focus:outline-hidden"
              >
                {typeof children === 'function'
                  ? children(() => {
                      state.close();
                    })
                  : children}
              </AriaDialog>
            </AriaModal>
          </>
        )}
      </AriaModalOverlay>
    </AriaDialogTrigger>
  );
}
