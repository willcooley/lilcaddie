import {DATE_PIPE_DEFAULT_OPTIONS, DOCUMENT} from '@angular/common';
import {provideHttpClient} from '@angular/common/http';
import {
  afterNextRender,
  type EnvironmentProviders,
  type Provider,
  provideBrowserGlobalErrorListeners,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  resource,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {takeUntilDestroyed, toSignal} from '@angular/core/rxjs-interop';
import {MatButton} from '@angular/material/button';
import {MatMenu, MatMenuItem, MatMenuTrigger} from '@angular/material/menu';
import {
  NavigationEnd,
  provideRouter,
  Router,
  RouterLink,
  RouterOutlet,
  withInMemoryScrolling,
} from '@angular/router';
import {filter, map} from 'rxjs';
import {
  type Area,
  areaPageOf,
  areasSeenBy,
  BOARD,
  CHANGE_PASSWORD_PAGE,
  NEEDS_YOU,
  PEOPLE,
  PROJECTS,
  REPOSITORIES,
  RUNS,
  TICKETS,
} from './addresses.js';
import {
  ClubhouseApi,
  isNotToBeAskedAgain,
  isToldToWait,
  problemText,
} from './clubhouse_api.js';
import {ColourScheme} from './colour_scheme.js';
import {focusOn} from './heading_focus.js';
import {Icon, type IconName} from './icon.js';
import {MenuShownIn} from './menu_shown_in.js';
import {areaOf, routes} from './routes.js';

export const DATE_FORMAT = 'd MMM y, HH:mm z';

/** How often in a row, at most, the server is asked again who is signed in after it failed to say. */
const SESSION_ASKED_AGAIN_AT_MOST = 3;
/** How long the first of those waits; each one after it waits twice as long. */
const SESSION_ASKED_AGAIN_AFTER_MS = 250;
/** How long after the server said to wait, with status 429, a page shown starts no new round of asking. */
const TOLD_TO_WAIT_MS = 60_000;

/** The id of the navigation bar, which the button that unfolds it at narrow widths names. */
const NAVIGATION = 'clubhouse-navigation';

const AREA_ICONS: Readonly<Record<Area['name'], IconName>> = {
  [NEEDS_YOU.name]: 'needsYou',
  [BOARD.name]: 'board',
  [PROJECTS.name]: 'projects',
  [TICKETS.name]: 'tickets',
  [REPOSITORIES.name]: 'repositories',
  [RUNS.name]: 'runs',
  [PEOPLE.name]: 'people',
};

interface SchemeOffer {
  readonly icon: IconName;
  readonly name: string;
}

/** What the scheme control offers, by the scheme the page is shown in: always the other one. */
const SCHEME_OFFERS: Readonly<
  Record<ReturnType<ColourScheme['shown']>, SchemeOffer>
> = {
  light: {icon: 'moon', name: 'Use the dark scheme'},
  dark: {icon: 'sun', name: 'Use the light scheme'},
};

export const appProviders: ReadonlyArray<Provider | EnvironmentProviders> = [
  provideBrowserGlobalErrorListeners(),
  provideHttpClient(),
  provideRouter(
    routes,
    withInMemoryScrolling({scrollPositionRestoration: 'enabled'})
  ),
  {provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: {dateFormat: DATE_FORMAT}},
];

@Component({
  selector: 'clubhouse-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Icon,
    MatButton,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
    MenuShownIn,
    RouterLink,
    RouterOutlet,
  ],
  template: `
    <header class="frame">
      <p class="product">{{ product }}</p>
      @if (somebodyKnown()) {
        &ngsp;
        <button
          matButton
          type="button"
          class="unfold"
          [attr.aria-controls]="navigation"
          [attr.aria-expanded]="navigationUnfolded()"
          (click)="navigationUnfolded.set(!navigationUnfolded())"
        >
          <clubhouse-icon name="pages" />Pages
        </button>
        &ngsp;
        <nav
          aria-label="Main"
          [id]="navigation"
          [class.unfolded]="navigationUnfolded()"
        >
          @for (shown of areas(); track shown.area.name) {
            <a
              [routerLink]="shown.page"
              [attr.aria-current]="
                shown.area.name === currentArea() ? 'page' : null
              "
              (click)="navigationUnfolded.set(false)"
              ><clubhouse-icon [name]="shown.icon" />{{ shown.area.name }}</a
            >&ngsp;
          }
        </nav>
        &ngsp;
        <button
          matButton
          type="button"
          [clubhouseMenuShownIn]="page"
          [matMenuTriggerFor]="account"
        >
          <clubhouse-icon name="account" />Account
        </button>
        <mat-menu #account="matMenu" xPosition="before">
          @if (signedInAs(); as who) {
            <div class="account-says">Signed in as {{ who }}</div>
          }
          @if (hasAccount()) {
            <a mat-menu-item [routerLink]="changePasswordPage"
              >Change password</a
            >
          }
          <button mat-menu-item type="button" (click)="signOut()">
            Sign out
          </button>
        </mat-menu>
      }
      &ngsp;
      <button
        matButton
        type="button"
        class="scheme"
        [attr.aria-label]="schemeOffer().name"
        (click)="scheme.toggle()"
      >
        <clubhouse-icon [name]="schemeOffer().icon" />
      </button>
    </header>
    <main #page class="frame">
      @if (problem(); as text) {
        <p class="problem" role="alert">You are still signed in. {{ text }}</p>
      }
      <router-outlet (activate)="pageShown()" />
    </main>
  `,
})
export class App {
  private readonly api = inject(ClubhouseApi);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly page = viewChild.required<ElementRef<HTMLElement>>('page');
  private firstPageShown = false;

  protected readonly product = 'Clubhouse';
  protected readonly scheme = inject(ColourScheme);
  protected readonly schemeOffer = computed(
    () => SCHEME_OFFERS[this.scheme.shown()]
  );
  protected readonly somebodyKnown = this.api.somebodyKnown;
  /** The name the server gives for who is signed in, or their role where it gives none; unknown until it says. */
  protected readonly signedInAs = computed(() => {
    const caller = this.api.caller();
    return caller === null ? null : (caller.name ?? caller.role);
  });
  /** Whether who is signed in has a password here to change; not before the server says so. */
  protected readonly hasAccount = computed(
    () => this.api.caller()?.account === true
  );
  protected readonly changePasswordPage = CHANGE_PASSWORD_PAGE;
  /** The areas whoever is signed in may see, each with its page and icon. */
  protected readonly areas = computed(() =>
    areasSeenBy(this.api.caller()?.role ?? null, this.api.way()).map(area => ({
      area,
      page: areaPageOf(area),
      icon: AREA_ICONS[area.name],
    }))
  );
  private readonly navigationEnds = this.router.events.pipe(
    filter(event => event instanceof NavigationEnd)
  );
  protected readonly currentArea = toSignal(
    this.navigationEnds.pipe(
      map(() => areaOf(this.router.routerState.snapshot.root)?.name ?? null)
    ),
    {initialValue: null}
  );
  protected readonly navigation = NAVIGATION;
  /** Whether the navigation bar is shown where narrow widths fold it behind its button; each page shown folds it. */
  protected readonly navigationUnfolded = signal(false);
  /** How often the frame has asked who is signed in; none until it first asks. */
  private readonly askings = signal<number | undefined>(undefined);
  /**
   * Asks who is signed in once the first page is shown, unless the server has said already, and again whenever a
   * session is lost, or gained while the server has named nobody, and on each page shown while a session is held and
   * the server has named nobody. A failure stays unshown: the server is asked again a few times, unless its answer
   * leaves no use in that, and the header says less until it answers. Once the last asking ended in such an answer, a
   * page shown starts no asking either: for good after an answer in another shape, and after a 429 until a minute has
   * passed since it was answered. Two askings may still follow straight after a 429: the first page's, where the
   * 429 answered a guard's own asking, which leaves the way unknown; and the one for a session gained on a first
   * load whose asking the 429 answered.
   */
  protected readonly session = resource({
    params: () => this.askings(),
    loader: async () => {
      try {
        return await this.api.session();
      } catch (error) {
        if (isToldToWait(error)) this.waitAsTold();
        throw error;
      }
    },
  });
  /** Runs out a minute after the server last said to wait; none while no such minute runs. */
  private toldToWait: ReturnType<typeof setTimeout> | undefined = undefined;
  /** Whether a session was held when the frame last looked. */
  private sessionWasHeld = false;
  /** How often the server has been asked again in this round of asking. */
  private sessionAskedAgain = 0;
  protected readonly problem = signal<string | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.toldToWait);
    });
    this.navigationEnds.pipe(takeUntilDestroyed()).subscribe(() => {
      this.navigationUnfolded.set(false);
      // A guard that was answered on the way to the first page has told the frame already; one that failed has not.
      const firstAsking =
        this.askings() === undefined && this.api.way() === null;
      const nobodyNamed =
        this.api.signedIn() &&
        this.api.caller() === null &&
        !this.session.isLoading() &&
        this.mayStartAsking(this.session.error());
      if (firstAsking || nobodyNamed) this.startAsking();
    });
    effect(() => {
      const held = this.api.signedIn();
      if (held === this.sessionWasHeld) return;
      this.sessionWasHeld = held;
      // Where the server has already named who is signed in, a session gained tells the frame nothing new.
      if (held && untracked(this.api.caller) !== null) return;
      this.startAsking();
    });
    effect(onCleanup => {
      const status = this.session.status();
      if (status !== 'error') return;
      if (isNotToBeAskedAgain(this.session.error())) return;
      if (this.sessionAskedAgain >= SESSION_ASKED_AGAIN_AT_MOST) return;
      const wait = SESSION_ASKED_AGAIN_AFTER_MS * 2 ** this.sessionAskedAgain;
      const waiting = setTimeout(() => {
        this.sessionAskedAgain++;
        this.ask();
      }, wait);
      onCleanup(() => {
        clearTimeout(waiting);
      });
    });
  }

  /** Whether a page shown may start a round of asking after the last asking ended in `error`. */
  private mayStartAsking(error: unknown): boolean {
    if (!isNotToBeAskedAgain(error)) return true;
    return isToldToWait(error) && this.toldToWait === undefined;
  }

  /** Starts the minute in which a page shown starts no round of asking, anew where one runs. */
  private waitAsTold(): void {
    clearTimeout(this.toldToWait);
    this.toldToWait = setTimeout(() => {
      this.toldToWait = undefined;
    }, TOLD_TO_WAIT_MS);
  }

  /** Starts a round of asking, which may ask again as often as the first round. */
  private startAsking(): void {
    this.sessionAskedAgain = 0;
    this.ask();
  }

  private ask(): void {
    this.askings.update(times => (times ?? 0) + 1);
  }

  /** Moves the focus to the new page's heading, since no document is loaded. */
  protected pageShown(): void {
    this.problem.set(null);
    if (!this.firstPageShown) {
      this.firstPageShown = true;
      return;
    }
    afterNextRender(
      () => {
        const heading = this.page().nativeElement.querySelector('h1');
        if (heading !== null) focusOn(heading, {preventScroll: true});
      },
      {injector: this.injector}
    );
  }

  protected async signOut(): Promise<void> {
    this.problem.set(null);
    try {
      await this.api.signOut();
    } catch (error) {
      this.problem.set(problemText(error));
      return;
    }
    // Loading the document anew leaves nothing of what was shown in memory.
    this.document.location.assign('/');
  }
}
