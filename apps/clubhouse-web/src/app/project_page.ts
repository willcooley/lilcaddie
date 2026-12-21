import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  resource,
  signal,
  viewChild,
  viewChildren,
  type WritableSignal,
} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {MatButton} from '@angular/material/button';
import {MatDialog, type MatDialogRef} from '@angular/material/dialog';
import {MatFormField, MatHint, MatLabel} from '@angular/material/form-field';
import {MatInput} from '@angular/material/input';
import {MatMenu, MatMenuItem, MatMenuTrigger} from '@angular/material/menu';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {firstValueFrom} from 'rxjs';
import {areaPageOf, PROJECT_PARAMETER, PROJECTS} from './addresses.js';
import {ClubhouseApi, problemText, type Project} from './clubhouse_api.js';
import {focusOn, tryAgainFocusing} from './heading_focus.js';
import {Icon} from './icon.js';
import {LatestRuns} from './latest_runs.js';
import {MenuShownIn} from './menu_shown_in.js';
import {PageHelp} from './page_help.js';
import {
  keysShowEverything,
  limitsOnceCompanySignIn,
  mayChangeProjects,
  projectsLimit,
} from './project_rules.js';
import {askBeforeRemoving, type RemoveDialog} from './remove_dialog.js';
import {howToLink} from './role_words.js';

const LONGEST_REPOSITORY_NAME = 200;
const NOT_A_REPOSITORY_NAME = `A repository's name has 1 to ${LONGEST_REPOSITORY_NAME} characters.`;

const LONGEST_ADDRESS = 254;
const NOT_AN_ADDRESS = `An email address is text, one @, text, with no space, and at most ${LONGEST_ADDRESS} characters.`;
/** One @ with text on both sides of it, and nowhere a space or a character a reader would not see: the server's own rule. */
const ADDRESS = /^[^@\p{Z}\p{C}]+@[^@\p{Z}\p{C}]+$/u;

/** What an empty list says to somebody who may not add to it. */
const AN_ADMINISTRATOR_ADDS = 'An administrator can add the first one.';

/**
 * The words for one of the two lists a project holds, and the calls that change it.
 * `about` and `none` say who sees what only where they are told that projects limit it; an empty list shows both,
 * and `first`, what an administrator does first.
 * `fits` says whether the server would take an item, as typed without the spaces around it, and `doesNotFit` what to say where not.
 */
interface Kind {
  readonly heading: string;
  readonly about: (limits: boolean) => string;
  readonly none: (limits: boolean) => string;
  readonly first: string;
  readonly label: string;
  readonly hint: string;
  readonly fieldName: string;
  readonly fieldType: 'text' | 'email';
  readonly add: string;
  readonly fits: (item: string) => boolean;
  readonly doesNotFit: string;
  readonly listed: (project: Project) => readonly string[];
  readonly adding: (
    api: ClubhouseApi,
    project: string,
    item: string
  ) => Promise<void>;
  readonly removing: (
    api: ClubhouseApi,
    project: string,
    item: string
  ) => Promise<void>;
}

const KINDS: readonly Kind[] = [
  {
    heading: 'Repositories',
    about: () =>
      'Every checkout of a repository listed here belongs to this project. A repository is in one project at most.',
    none: limits =>
      `No repository is listed yet${limits ? ', so this project shows its people no checkout' : ''}.`,
    first: 'Add the first one below.',
    label: 'Repository',
    hint: 'The name its checkouts are listed under',
    fieldName: 'repository',
    fieldType: 'text',
    add: 'Add the repository',
    fits: item => item.length > 0 && item.length <= LONGEST_REPOSITORY_NAME,
    doesNotFit: NOT_A_REPOSITORY_NAME,
    listed: project => project.repositories,
    adding: (api, project, item) => api.addRepository(project, item),
    removing: (api, project, item) => api.removeRepository(project, item),
  },
  {
    heading: 'People',
    about: limits =>
      `${limits ? 'The people named here see the checkouts of this project’s repositories. ' : ''}A person can be added before they first sign in.`,
    none: limits =>
      `Nobody is named yet${limits ? ', so only administrators see this project’s checkouts' : ''}.`,
    first: 'Add the first person below.',
    label: 'Email address',
    hint: 'The address of their company account',
    fieldName: 'email',
    fieldType: 'email',
    add: 'Add the person',
    // The server keeps an address in lower case, and measures and matches it so.
    fits: item => {
      const kept = item.toLowerCase();
      return kept.length <= LONGEST_ADDRESS && ADDRESS.test(kept);
    },
    doesNotFit: NOT_AN_ADDRESS,
    listed: project => project.people,
    adding: (api, project, item) => api.addPerson(project, item),
    removing: (api, project, item) => api.removePerson(project, item),
  },
];

/** A sentence the page says about one item of a list: the item, and the words that follow it. */
interface ItemSaid {
  readonly item: string;
  readonly words: string;
}

@Component({
  selector: 'clubhouse-item-sentence',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="identifier">{{ said().item }}</span
    >&ngsp;{{ said().words }}`,
})
class ItemSentence {
  readonly said = input.required<ItemSaid>();
}

/** One of a project's two lists as the page holds it: its words, and where a change to it stands. */
interface Part extends Kind {
  readonly formShown: WritableSignal<boolean>;
  readonly typed: WritableSignal<string>;
  readonly changing: WritableSignal<boolean>;
  readonly changed: WritableSignal<ItemSaid | null>;
  readonly notAdded: WritableSignal<string | null>;
  readonly notRemoved: WritableSignal<string | null>;
}

@Component({
  selector: 'clubhouse-project-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Icon,
    ItemSentence,
    LatestRuns,
    MatButton,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
    MenuShownIn,
    PageHelp,
    RouterLink,
  ],
  template: `
    <nav aria-label="Way back">
      <a [routerLink]="allProjects">All projects</a>
    </nav>
    <h1 #pageHeading>{{ heading() }}</h1>
    <clubhouse-page-help>
      @for (part of parts; track part.heading) {
        <p>{{ part.about(limits()) }}</p>
      }
      @if (limitsNote(); as note) {
        <p>{{ note }}</p>
      }
    </clubhouse-page-help>
    @if (keysNote(); as note) {
      <p>{{ note }}</p>
    }

    @if (held.error(); as error) {
      <!-- Drawn anew to be read again: while the dialog asked, the page behind it was hidden from screen readers. -->
      @for (told of [timesTold()]; track told) {
        <p class="problem" role="alert">{{ error.message }}</p>
      }
      <div role="status">
        @for (said of changes(); track said.item + said.words) {
          <p><clubhouse-item-sentence [said]="said" /></p>
        }
      </div>
      <p role="status">
        @if (notRemovedWhileAsking(); as said) {
          <clubhouse-item-sentence [said]="said" />
        }
      </p>
      <button matButton="outlined" type="button" (click)="tryAgain()">
        Try again
      </button>
    } @else if (held.hasValue()) {
      @let project = held.value();
      @for (part of parts; track part.heading) {
        @let items = part.listed(project);
        <section>
          <h2 #heading>{{ part.heading }}</h2>
          @if (administrator()) {
            <button
              matButton="filled"
              type="button"
              [attr.aria-expanded]="part.formShown()"
              (click)="toggleForm(part)"
            >
              <clubhouse-icon name="add" />
              Add
            </button>
            @if (part.formShown()) {
              <form class="short-form" novalidate (submit)="add(part, $event)">
                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-label>{{ part.label }}</mat-label>
                  <input
                    #field
                    matInput
                    autocomplete="off"
                    required
                    [type]="part.fieldType"
                    [name]="part.fieldName"
                    [value]="part.typed()"
                    (input)="part.typed.set(field.value)"
                  />
                  <mat-hint>{{ part.hint }}</mat-hint>
                </mat-form-field>
                @if (part.notAdded(); as text) {
                  <p class="problem" role="alert">{{ text }}</p>
                }
                <button
                  matButton="filled"
                  type="submit"
                  [disabled]="part.changing()"
                  disabledInteractive
                >
                  {{ part.add }}
                </button>
              </form>
            }
          }
          @if (items.length > 0) {
            <ul class="listed" role="list">
              @for (item of items; track item) {
                <li #row>
                  <span class="identifier">{{ item }}</span>
                  @if (administrator()) {
                    <button
                      matButton="outlined"
                      type="button"
                      #trigger="matMenuTrigger"
                      clubhouseMenuShownIn
                      [matMenuTriggerFor]="actions"
                      [attr.aria-label]="'Actions for ' + item"
                    >
                      <clubhouse-icon name="more" />
                      Actions
                    </button>
                    <mat-menu #actions="matMenu">
                      <button
                        mat-menu-item
                        type="button"
                        [disabled]="part.changing()"
                        (click)="remove(part, item, heading, row, trigger)"
                      >
                        Remove
                      </button>
                    </mat-menu>
                  }
                </li>
              }
            </ul>
          } @else {
            <p>{{ part.about(limits()) }}</p>
            <p>
              {{ part.none(limits()) }}
              {{ administrator() ? part.first : anAdministratorAdds }}
            </p>
          }
          @if (part.notRemoved(); as text) {
            <p class="problem" role="alert">{{ text }}</p>
          }
          <div role="status">
            @if (part.changed(); as said) {
              <p><clubhouse-item-sentence [said]="said" /></p>
            }
          </div>
        </section>
      }
      <section>
        <h2>Latest runs</h2>
        @if (project.latestRuns.length > 0) {
          <clubhouse-latest-runs [runs]="project.latestRuns" />
        } @else {
          <p>
            No run has been received from this project’s repositories yet.
            {{ howToLink() }}; its runs are listed here as they end.
          </p>
        }
      </section>
    } @else {
      <p role="status">Loading the project…</p>
    }
  `,
})
export class ProjectPage {
  private readonly api = inject(ClubhouseApi);
  private readonly dialog = inject(MatDialog);
  private readonly destroyed = inject(DestroyRef);
  private readonly injector = inject(Injector);

  protected readonly allProjects = areaPageOf(PROJECTS);
  protected readonly anAdministratorAdds = AN_ADMINISTRATOR_ADDS;
  protected readonly administrator = computed(() =>
    mayChangeProjects(this.api)
  );
  /** What fills the empty Latest runs section. */
  protected readonly howToLink = computed(() =>
    howToLink(this.api.caller()?.role, 'a checkout of one of them')
  );

  private readonly visit = toSignal(inject(ActivatedRoute).paramMap, {
    requireSync: true,
  });
  private readonly id = computed(
    () => this.visit().get(PROJECT_PARAMETER) ?? ''
  );
  protected readonly held = resource({
    params: () => this.id(),
    loader: ({params: id}) => this.api.project(id),
  });
  private readonly pageHeading =
    viewChild.required<ElementRef<HTMLElement>>('pageHeading');
  protected readonly tryAgain = tryAgainFocusing(this.held, () =>
    this.pageHeading()
  );
  protected readonly heading = computed(() =>
    this.held.hasValue() ? `Project ${this.held.value().name}` : 'Project'
  );
  protected readonly keysNote = computed(() =>
    keysShowEverything(this.api.way())
  );
  protected readonly limitsNote = computed(() =>
    limitsOnceCompanySignIn(this.api.way())
  );
  protected readonly limits = computed(() => projectsLimit(this.api.way()));

  protected readonly parts: readonly Part[] = KINDS.map(kind => ({
    ...kind,
    formShown: this.ofThisProject(false),
    typed: this.ofThisProject(''),
    changing: this.ofThisProject(false),
    changed: this.ofThisProject<ItemSaid | null>(null),
    notAdded: this.ofThisProject<string | null>(null),
    notRemoved: this.ofThisProject<string | null>(null),
  }));
  /** What was changed on this visit, for where the project could not be loaded again after it. */
  protected readonly changes = computed(() =>
    this.parts.map(part => part.changed()).filter(said => said !== null)
  );
  /** What a removal confirmed after the lists went while the dialog asked did not do. */
  protected readonly notRemovedWhileAsking =
    this.ofThisProject<ItemSaid | null>(null);

  private readonly fields = viewChildren<ElementRef<HTMLInputElement>>('field');
  /** Whether a list was changed and the project as it now is has not come back since. */
  private changedSinceLoaded = false;
  /** The dialog that asks before a removal, while it is open. */
  private asking: MatDialogRef<RemoveDialog, boolean> | null = null;
  /** Whether the lists went while the dialog asked, so that the page's heading takes the focus once it has closed. */
  private listsWentWhileAsking = false;
  /** How many times the alert has been drawn anew once the dialog closed, so that it is read again. */
  protected readonly timesTold = signal(0);

  constructor() {
    this.destroyed.onDestroy(() => this.asking?.close());
    effect(() => {
      const status = this.held.status();
      if (status === 'reloading') return;
      if (status === 'resolved') this.notRemovedWhileAsking.set(null);
      // What held the focus, a list's heading or the button that added to it, goes with the lists.
      if (status === 'error' && this.changedSinceLoaded) {
        if (this.asking === null) {
          focusOn(this.pageHeading().nativeElement);
        } else {
          this.listsWentWhileAsking = true;
        }
      }
      this.changedSinceLoaded = false;
    });
  }

  protected toggleForm(part: Part): void {
    part.formShown.update(shown => !shown);
    if (!part.formShown()) return;
    afterNextRender(
      () =>
        this.fields()
          .find(field => field.nativeElement.name === part.fieldName)
          ?.nativeElement.focus(),
      {injector: this.injector}
    );
  }

  protected async add(part: Part, submitted: Event): Promise<void> {
    submitted.preventDefault();
    const item = part.typed().trim();
    if (!part.fits(item)) {
      if (part.changing()) return;
      this.forget(part);
      part.notAdded.set(part.doesNotFit);
      return;
    }
    const added = await this.change(
      part,
      part.notAdded,
      {item, words: 'was added to this project.'},
      project => part.adding(this.api, project, item)
    );
    if (added) part.typed.set('');
  }

  protected async remove(
    part: Part,
    item: string,
    heading: HTMLElement,
    row: HTMLElement,
    trigger: MatMenuTrigger
  ): Promise<void> {
    if (this.asking !== null || part.changing()) return;
    const visit = this.visit();
    this.asking = askBeforeRemoving(this.dialog, item);
    // The dialog opens from a menu item, which is gone once it closes, so the page says where the focus goes.
    const confirmed = await firstValueFrom(this.asking.afterClosed());
    this.asking = null;
    const listsWent = this.listsWentWhileAsking;
    this.listsWentWhileAsking = false;
    if (this.destroyed.destroyed || this.visit() !== visit) return;
    if (listsWent) {
      // The list's heading and the button that was pressed went with the lists, and what the page says
      // of the project can no longer be trusted, so nothing is removed.
      this.timesTold.update(times => times + 1);
      if (confirmed === true) {
        this.notRemovedWhileAsking.set({
          item,
          words: 'was not removed: the project could not be loaded again.',
        });
      }
      focusOn(this.pageHeading().nativeElement);
      return;
    }
    if (confirmed !== true) {
      // The row's menu button goes with its row.
      if (row.isConnected) {
        trigger.focus();
      } else {
        focusOn(heading);
      }
      return;
    }
    const removed = await this.change(
      part,
      part.notRemoved,
      {item, words: 'was removed from this project.'},
      project => part.removing(this.api, project, item)
    );
    // The button that held the focus goes with the item it removed.
    if (removed) focusOn(heading);
  }

  /**
   * Asks the server for one change to a list, then for the project as it now is.
   * Says whether the change was made on the visit that asked for it.
   */
  private async change(
    part: Part,
    problem: WritableSignal<string | null>,
    done: ItemSaid,
    ask: (project: string) => Promise<void>
  ): Promise<boolean> {
    if (part.changing()) return false;
    const visit = this.visit();
    const sameVisit = (): boolean => this.visit() === visit;
    part.changing.set(true);
    this.forget(part);
    try {
      await ask(this.id());
      if (!sameVisit()) return false;
      part.changed.set(done);
      this.changedSinceLoaded = true;
      this.held.reload();
      return true;
    } catch (error) {
      if (sameVisit()) problem.set(problemText(error));
      return false;
    } finally {
      if (sameVisit()) part.changing.set(false);
    }
  }

  /** Takes away what the page says of the last change to a list, made or not. */
  private forget(part: Part): void {
    part.changed.set(null);
    part.notAdded.set(null);
    part.notRemoved.set(null);
  }

  /** A value that starts anew when another project is shown. */
  private ofThisProject<T>(start: T): WritableSignal<T> {
    return linkedSignal<string, T>({
      source: this.id,
      computation: () => start,
    });
  }
}
