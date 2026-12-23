import {Component} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {describe, expect, it} from 'vitest';
import {RunChange, type RunRow, RunRows} from './run_rows.js';

const RECEIVED = '2026-03-01T11:00:00.000Z';

/** A table of the runs of one repository, which names no repository, with a control that changes each run. */
@Component({
  selector: 'clubhouse-run-rows-host',
  imports: [RunChange, RunRows],
  template: `
    <ng-template #taking [clubhouseRunChange]="runs" let-run>
      <button type="button">Take {{ run.id }}</button>
    </ng-template>
    <clubhouse-run-rows [runs]="runs" [change]="taking" />
  `,
})
class Host {
  readonly runs: readonly RunRow[] = [
    {
      id: 'r_1',
      loop: 'ship',
      state: 'completed',
      mark: 'signed',
      receivedAt: RECEIVED,
      runPage: ['/', 'checkouts', 'c1', 'runs', 'r_1'],
    },
  ];
}

describe('the table of runs', () => {
  it('gives each run its control to change it in a column "Change", where the table names no repository', async () => {
    // Arrange
    TestBed.configureTestingModule({providers: [provideRouter([])]});
    const fixture = TestBed.createComponent(Host);

    // Act
    await fixture.whenStable();

    // Assert
    const shown = fixture.nativeElement as HTMLElement;
    const headers = [...shown.querySelectorAll('th')].map(header =>
      header.textContent.trim()
    );
    const changes = [
      ...shown.querySelectorAll('tbody td[data-label="Change"]'),
    ].map(cell => cell.textContent.trim());
    expect(headers).toEqual([
      'Run',
      'Kind of work',
      'Outcome',
      'Mark',
      'Received',
      'Change',
    ]);
    expect(changes).toEqual(['Take r_1']);
  });
});
