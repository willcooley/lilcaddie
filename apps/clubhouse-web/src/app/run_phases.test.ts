import {provideHttpClient} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import {type ComponentFixture, TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import axe from 'axe-core';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {textOf, textsOf} from '../testing/page_parts.js';
import {RunPhases} from './run_phases.js';

const RECORD = '/api/checkouts/c_1/runs/r_1';

const SERVER_FAILED = {status: 500, statusText: 'Internal Server Error'};

/** When the run of these tests was last heard of. */
const AT = '2026-12-01T10:00:00Z';

let server: HttpTestingController;
let fixture: ComponentFixture<RunPhases>;

beforeEach(() => {
  // A test that failed with a request still open leaves its bar set up; the next one starts without it.
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
    ],
  });
  server = TestBed.inject(HttpTestingController);
});

afterEach(() => {
  server.verify();
});

/** A run's record as the server gives it, with the phases it has entered. */
const recordOf = (phases: readonly object[]): object => ({
  id: 'r_1',
  loop: 'feature',
  state: 'active',
  mark: 'verified',
  receivedAt: AT,
  checkedAt: AT,
  level: 'results',
  goal: 'Fix the till',
  phases,
  tickets: [],
});

const passed = (name: string): object => ({name, passed: true});
const failed = (name: string): object => ({name, passed: false});

/** Shows the bar for the run `run` of the checkout `checkout`, and gives the request it makes for the run's record. */
async function shownFor(checkout: string, run: string): Promise<TestRequest> {
  fixture = TestBed.createComponent(RunPhases);
  fixture.componentRef.setInput('checkout', checkout);
  fixture.componentRef.setInput('run', run);
  fixture.detectChanges();
  return vi.waitFor(() =>
    server.expectOne({
      method: 'GET',
      url: `/api/checkouts/${checkout}/runs/${run}`,
    })
  );
}

/** Lets an answer reach the bar, and draws what it then shows. */
async function drained(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 0));
  await fixture.whenStable();
  fixture.detectChanges();
}

/** Shows the bar of the run whose record names `phases`. */
async function shown(phases: readonly object[]): Promise<void> {
  const asked = await shownFor('c_1', 'r_1');
  asked.flush(recordOf(phases));
  await drained();
}

function bar(): HTMLElement {
  const found: unknown = fixture.nativeElement;
  if (!(found instanceof HTMLElement)) throw new Error('No bar is shown.');
  return found;
}

/** What each part of the bar says, in order. */
const parts = (): string[] => textsOf(bar(), 'ol > li');

describe('the bar of the phases of a run', () => {
  it('reads the record of the run it is given, in the checkout it is given', async () => {
    // Arrange
    const checkout = 'c_7';
    const run = 'r_42';

    // Act
    const asked = await shownFor(checkout, run);

    // Assert
    expect(asked.request.urlWithParams).toBe('/api/checkouts/c_7/runs/r_42');
    asked.flush(recordOf([]));
    await drained();
  });

  it('shows a part for each phase the run has entered, in the order it entered them', async () => {
    // Arrange
    const phases = [
      {name: 'idea', checks: [passed('doc-complete')]},
      {name: 'plan', checks: [passed('doc-complete')]},
      {name: 'build', checks: [passed('tests-run')]},
    ];

    // Act
    await shown(phases);

    // Assert
    expect(parts()).toEqual(['idea: passed', 'plan: passed', 'build: passed']);
  });

  it.each([
    [
      'passed where every check of its latest judging passed',
      [passed('doc-complete'), passed('tests-run')],
      'passed',
    ],
    [
      'failed where one check of its latest judging failed, whatever the others',
      [passed('doc-complete'), failed('tests-run'), passed('lint')],
      'failed',
    ],
    ['under way where it has not been judged yet', [], 'under way'],
  ])('says in words that a phase %s', async (_kind, checks, standing) => {
    // Arrange
    const phases = [{name: 'build', checks}];

    // Act
    await shown(phases);

    // Assert
    expect(parts()).toEqual([`build: ${standing}`]);
    expect(
      [...bar().querySelectorAll('ol > li')].map(part =>
        part.getAttribute('data-standing')
      )
    ).toEqual([standing]);
  });

  it('says under the bar how many phases the run has entered, which is the latest, and how that one stands', async () => {
    // Arrange
    const phases = [
      {name: 'idea', checks: [passed('doc-complete')]},
      {name: 'plan', checks: [passed('doc-complete')]},
      {name: 'build', checks: [failed('tests-run')]},
    ];

    // Act
    await shown(phases);

    // Assert
    expect(textsOf(bar(), 'p')).toEqual(['Phase 3, build: failed.']);
  });

  it('names the bar "Phases so far" as a list in order', async () => {
    // Arrange
    const phases = [{name: 'plan', checks: []}];

    // Act
    await shown(phases);

    // Assert
    expect(
      [...bar().querySelectorAll('ol')].map(list =>
        list.getAttribute('aria-label')
      )
    ).toEqual(['Phases so far']);
  });

  it('shows nothing until the record has come', async () => {
    // Arrange
    const asked = await shownFor('c_1', 'r_1');

    // Act
    fixture.detectChanges();

    // Assert
    const shownMeanwhile = textOf(bar());
    asked.flush(recordOf([{name: 'plan', checks: []}]));
    await drained();
    expect(shownMeanwhile).toBe('');
    expect(parts()).toEqual(['plan: under way']);
  });

  it('shows no bar and says nothing where the run has entered no phase', async () => {
    // Arrange
    const phases: object[] = [];

    // Act
    await shown(phases);

    // Assert
    expect(bar().querySelectorAll('ol, p')).toHaveLength(0);
    expect(textOf(bar())).toBe('');
  });

  it('shows no bar and says nothing where the record of the run cannot be read', async () => {
    // Arrange
    const asked = await shownFor('c_1', 'r_1');

    // Act
    asked.flush(null, SERVER_FAILED);

    // Assert
    await drained();
    expect(bar().querySelectorAll('ol, p')).toHaveLength(0);
    expect(textOf(bar())).toBe('');
  });

  it('shows no bar where the server gives a record of another shape than agreed', async () => {
    // Arrange
    const asked = await shownFor('c_1', 'r_1');

    // Act
    asked.flush({phases: [{name: 'plan'}]});

    // Assert
    await drained();
    expect(bar().querySelectorAll('ol, p')).toHaveLength(0);
  });

  it('reads the record of the next run, and shows its phases, where it is given another run', async () => {
    // Arrange
    await shown([{name: 'plan', checks: [passed('doc-complete')]}]);

    // Act
    fixture.componentRef.setInput('run', 'r_2');
    fixture.detectChanges();

    // Assert
    const asked = await vi.waitFor(() =>
      server.expectOne({method: 'GET', url: '/api/checkouts/c_1/runs/r_2'})
    );
    asked.flush(recordOf([{name: 'idea', checks: []}]));
    await drained();
    server.expectNone({method: 'GET', url: RECORD});
    expect(parts()).toEqual(['idea: under way']);
  });

  it('passes the accessibility check with a bar of three phases shown', async () => {
    // Arrange
    await shown([
      {name: 'idea', checks: [passed('doc-complete')]},
      {name: 'plan', checks: [failed('doc-complete')]},
      {name: 'build', checks: []},
    ]);

    // Act
    const report = await axe.run(bar(), {
      rules: {'color-contrast': {enabled: false}},
    });

    // Assert
    expect(report.violations.map(violation => violation.id)).toEqual([]);
    expect(parts()).toHaveLength(3);
  });
});
