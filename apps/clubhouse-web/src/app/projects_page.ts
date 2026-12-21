import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  Injector,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import {MatButton} from '@angular/material/button';
import {MatFormField, MatLabel} from '@angular/material/form-field';
import {MatInput} from '@angular/material/input';
import {RouterLink} from '@angular/router';
import {projectPageOf} from './addresses.js';
import {ClubhouseApi, problemText, type Project} from './clubhouse_api.js';
import {tryAgainFocusing} from './heading_focus.js';
import {Icon} from './icon.js';
import {LatestRuns} from './latest_runs.js';
import {PageHelp} from './page_help.js';
import {
  keysShowEverything,
  limitsOnceCompanySignIn,
  mayChangeProjects,
  projectsLimit,
} from './project_rules.js';
import {IN_NO_PROJECT} from './role_words.js';

const MADE_NOT_LOADED_AGAIN =
  'The project was made, but the list could not be loaded again.';

/** The most characters a project's name has, as the server limits it. */
const LONGEST_PROJECT_NAME = 100;
const NOT_A_PROJECT_NAME = `A name has 1 to ${LONGEST_PROJECT_NAME} characters.`;

/** What a project is, saying who sees what only where projects limit it. */
const whatAProjectIs = (limits: boolean): string =>
  `A project lists repositories and names people.${limits ? ' Those people see the checkouts of those repositories, and of no others.' : ''}`;

/** A project as the list shows it: the address of its own page, and its attention and people in words. */
interface ProjectRow extends Project {
  readonly projectPage: readonly string[];
  readonly attentionText: string;
  readonly peopleText: string;
}

/** How many people a project names, in words. */
const peopleCounted = (project: Project): string =>
  project.people.length === 1 ? '1 person' : `${project.people.length} people`;

const asRow = (project: Project): ProjectRow => ({
  ...project,
  projectPage: projectPageOf(project.id),
  attentionText: project.attention.join('; '),
  peopleText: peopleCounted(project),
});

@Component({
  selector: 'clubhouse-projects-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Icon,
    LatestRuns,
    MatButton,
    MatFormField,
    MatInput,
    MatLabel,
    PageHelp,
    RouterLink,
  ],
  template: `
    <h1 #pageHeading>Projects</h1>
    <clubhouse-page-help>
      <p>{{ definition() }}</p>
      @if (limitsNote(); as note) {
        <p>{{ note }}</p>
      }
    </clubhouse-page-help>
    @if (keysNote(); as note) {
      <p>{{ note }}</p>
    }

    @if (list.error(); as error) {
      <p class="problem" role="alert">{{ error.message }}</p>
      <button matButton="outlined" type="button" (click)="tryAgain()">
        Try again
      </button>
    } @else if (list.hasValue()) {
      @let projects = list.value();
      @if (projects.length > 0) {
        <ul class="projects" role="list" aria-label="Projects">
          @for (project of projects; track project.id) {
            <li>
              <h2>
                <a [routerLink]="project.projectPage">{{ project.name }}</a>
              </h2>
              @if (project.attention.length > 0) {
                <p class="attention">
                  Needs attention: {{ project.attentionText }}.
                </p>
              }
              <p>
                Repositories:
                @for (repository of project.repositories; track repository) {
                  <span class="identifier">{{ repository }}</span>{{
                    $last ? '' : ','
                  }}
                } @empty {
                  <span>none yet</span>
                }
              </p>
              <p class="note">{{ project.peopleText }}</p>
              @if (project.latestRuns.length > 0) {
                <clubhouse-latest-runs [runs]="project.latestRuns" />
              } @else {
                <p>No run received yet.</p>
              }
            </li>
          }
        </ul>
      } @else {
        <p>{{ definition() }}</p>
        @if (administrator()) {
          <p>
            No project is made yet{{
              limits() ? ', so only administrators see any checkout' : ''
            }}. Make the first project below, then add its repositories and its
            people on its page.
          </p>
        } @else {
          <p>{{ inNoProject }}</p>
        }
      }

      @if (administrator()) {
        <button
          matButton="filled"
          type="button"
          [attr.aria-expanded]="formShown()"
          (click)="toggleForm()"
        >
          <clubhouse-icon name="add" />
          Make a project
        </button>
        @if (formShown()) {
          <form class="short-form" novalidate (submit)="make($event)">
            <mat-form-field appearance="outline">
              <mat-label>Name</mat-label>
              <input
                #field
                matInput
                name="name"
                autocomplete="off"
                required
                [value]="name()"
                (input)="name.set(field.value)"
              />
            </mat-form-field>
            @if (problem(); as text) {
              <p class="problem" role="alert">{{ text }}</p>
            }
            <button
              matButton="filled"
              type="submit"
              [disabled]="making()"
              disabledInteractive
            >
              Make the project
            </button>
          </form>
        }
      }
    } @else {
      <p role="status">Loading the projects…</p>
    }
    <div role="status">
      @if (made(); as text) {
        <p>{{ text }}</p>
      }
    </div>
  `,
})
export class ProjectsPage {
  private readonly api = inject(ClubhouseApi);
  private readonly injector = inject(Injector);

  protected readonly inNoProject = IN_NO_PROJECT;
  protected readonly keysNote = computed(() =>
    keysShowEverything(this.api.way())
  );
  protected readonly limitsNote = computed(() =>
    limitsOnceCompanySignIn(this.api.way())
  );
  protected readonly limits = computed(() => projectsLimit(this.api.way()));
  protected readonly definition = computed(() => whatAProjectIs(this.limits()));
  protected readonly administrator = computed(() =>
    mayChangeProjects(this.api)
  );
  private madeSinceLoaded = false;
  protected readonly list = resource({loader: () => this.loaded()});
  private readonly pageHeading =
    viewChild.required<ElementRef<HTMLElement>>('pageHeading');
  protected readonly tryAgain = tryAgainFocusing(this.list, () =>
    this.pageHeading()
  );

  protected readonly formShown = signal(false);
  protected readonly name = signal('');
  protected readonly making = signal(false);
  protected readonly problem = signal<string | null>(null);
  /** What says the last project asked for was made, kept while the list loads again. */
  protected readonly made = signal<string | null>(null);

  private readonly nameField = viewChild<ElementRef<HTMLInputElement>>('field');

  protected toggleForm(): void {
    this.formShown.update(shown => !shown);
    if (!this.formShown()) return;
    afterNextRender(() => this.nameField()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected async make(submitted: Event): Promise<void> {
    submitted.preventDefault();
    if (this.making()) return;
    const name = this.name().trim();
    this.problem.set(null);
    this.made.set(null);
    if (name.length === 0 || name.length > LONGEST_PROJECT_NAME) {
      this.problem.set(NOT_A_PROJECT_NAME);
      return;
    }
    this.making.set(true);
    try {
      const project = await this.api.makeProject(name);
      this.made.set(`${project.name} was made.`);
      this.madeSinceLoaded = true;
      this.name.set('');
      this.list.reload();
    } catch (error) {
      this.problem.set(problemText(error));
    } finally {
      this.making.set(false);
    }
  }

  /** The projects as the server lists them, each with its address; where that fails after a project was made, the problem says it was made. */
  private async loaded(): Promise<readonly ProjectRow[]> {
    try {
      const list = await this.api.projects();
      this.madeSinceLoaded = false;
      return list.projects.map(asRow);
    } catch (error) {
      if (!this.madeSinceLoaded) throw error;
      throw new Error(MADE_NOT_LOADED_AGAIN, {cause: error});
    }
  }
}
