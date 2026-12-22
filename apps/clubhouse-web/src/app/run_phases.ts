import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
} from '@angular/core';
import {ClubhouseApi, type Run} from './clubhouse_api.js';

const PHASE_STANDINGS = ['passed', 'failed', 'under way'] as const;
type PhaseStanding = (typeof PHASE_STANDINGS)[number];

/** A phase as the bar shows it: its name, and how its latest judging went. */
interface ShownPhase {
  readonly name: string;
  readonly standing: PhaseStanding;
}

/** How a phase stands: failed where a check of its latest judging failed, passed where all did, else not judged yet. */
function standingOf(phase: Run['phases'][number]): PhaseStanding {
  if (phase.checks.some(check => !check.passed)) return 'failed';
  return phase.checks.length > 0 ? 'passed' : 'under way';
}

/**
 * The phases a run has entered so far, as a bar with a part for each, read from the run's record when it is shown.
 * A record names the phases a run entered and not those still to come, so the bar says how far a run has come and
 * not how far it has to go. Each part says its phase and standing in words too. Where the record cannot be read, the
 * bar is left out: the run's own page says why.
 */
@Component({
  selector: 'clubhouse-run-phases',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (phases(); as shown) {
      @if (shown.length > 0) {
        <ol class="phases" aria-label="Phases so far">
          @for (phase of shown; track phase.name) {
            <li [attr.data-standing]="phase.standing">
              <span class="unseen">{{ phase.name }}: {{ phase.standing }}</span>
            </li>
          }
        </ol>
        <p class="note phases-say">{{ summary() }}</p>
      }
    }
  `,
})
export class RunPhases {
  private readonly api = inject(ClubhouseApi);

  readonly checkout = input.required<string>();
  readonly run = input.required<string>();

  private readonly record = resource({
    params: () => ({checkout: this.checkout(), run: this.run()}),
    loader: ({params}) => this.api.run(params.checkout, params.run),
  });
  protected readonly phases = computed((): readonly ShownPhase[] | null =>
    this.record.hasValue()
      ? this.record.value().phases.map(phase => ({
          name: phase.name,
          standing: standingOf(phase),
        }))
      : null
  );
  /** The latest phase and how it stands, with how many came before it. */
  protected readonly summary = computed(() => {
    const phases = this.phases() ?? [];
    const latest = phases.at(-1);
    if (latest === undefined) return '';
    return `Phase ${phases.length}, ${latest.name}: ${latest.standing}.`;
  });
}
