import {Component, signal} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {describe, expect, it} from 'vitest';
import {loadMore, type MoreState, ShowMore} from './show_more.js';

@Component({
  selector: 'clubhouse-show-more-host',
  imports: [ShowMore],
  template: `<clubhouse-show-more
    things="runs"
    [next]="next()"
    [adding]="adding()"
    [extended]="true"
    [problem]="null"
    (more)="asked.push($event)"
  />`,
})
class Host {
  readonly next = signal<string | null>(null);
  readonly adding = signal(false);
  readonly asked: Array<string | null> = [];
}

const state = (): MoreState => ({
  adding: signal(false),
  extended: signal(false),
  problem: signal<string | null>(null),
});

describe('loadMore', () => {
  it('asks once where it is called again while loading', async () => {
    // Arrange
    const more = state();
    let asked = 0;
    const answers: Array<(rows: string[]) => void> = [];
    const load = (): Promise<string[]> => {
      asked += 1;
      return new Promise(resolve => {
        answers.push(resolve);
      });
    };
    const added: string[][] = [];
    const first = loadMore(
      more,
      load,
      rows => added.push(rows),
      () => true
    );

    // Act
    const second = loadMore(
      more,
      load,
      rows => added.push(rows),
      () => true
    );

    // Assert
    for (const answer of answers) answer(['a']);
    await Promise.all([first, second]);
    expect(asked).toBe(1);
    expect(added).toEqual([['a']]);
  });

  it('drops the failure once a later call succeeds', async () => {
    // Arrange
    const more = state();
    await loadMore(
      more,
      () => Promise.reject(new Error('down')),
      () => undefined,
      () => true
    );
    expect(more.problem()).not.toBeNull();

    // Act
    await loadMore(
      more,
      () => Promise.resolve(['a']),
      () => undefined,
      () => true
    );

    // Assert
    expect(more.problem()).toBeNull();
    expect(more.extended()).toBe(true);
    expect(more.adding()).toBe(false);
  });

  it('adds nothing once its rows are no longer the ones shown, and leaves adding set and the problem cleared', async () => {
    // Arrange
    const more = state();
    more.problem.set('An earlier failure.');
    const added: string[][] = [];

    // Act
    await loadMore(
      more,
      () => Promise.resolve(['a']),
      rows => added.push(rows),
      () => false
    );

    // Assert
    expect(added).toEqual([]);
    expect(more.extended()).toBe(false);
    expect(more.adding()).toBe(true);
    expect(more.problem()).toBeNull();
  });
});

describe('ShowMore', () => {
  it('marks the button as turning clicks away, and keeps it in the tab order, once all runs are shown', () => {
    // Arrange
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const shown = fixture.nativeElement as HTMLElement;
    const found = shown.querySelector('button');
    if (found === null) throw new Error('No button is shown.');

    // Act
    const marked = found.getAttribute('aria-disabled');

    // Assert
    expect(found.textContent.trim()).toBe('All runs are shown');
    expect(found.disabled).toBe(false);
    expect(marked).toBe('true');
  });

  it('marks the button as turning clicks away, and keeps it in the tab order, while a page is loading', () => {
    // Arrange
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.next.set('p2');
    fixture.componentInstance.adding.set(true);
    fixture.detectChanges();
    const shown = fixture.nativeElement as HTMLElement;
    const found = shown.querySelector('button');
    if (found === null) throw new Error('No button is shown.');

    // Act
    const marked = found.getAttribute('aria-disabled');

    // Assert
    expect(found.textContent.trim()).toBe('Loading…');
    expect(found.disabled).toBe(false);
    expect(marked).toBe('true');
  });

  it('asks for the next page where a click is made with one to ask for', () => {
    // Arrange
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.next.set('p2');
    fixture.detectChanges();
    const shown = fixture.nativeElement as HTMLElement;
    const found = shown.querySelector('button');
    if (found === null) throw new Error('No button is shown.');

    // Act
    found.click();

    // Assert
    expect(found.textContent.trim()).toBe('Show more runs');
    expect(found.getAttribute('aria-disabled')).not.toBe('true');
    expect(fixture.componentInstance.asked).toEqual(['p2']);
  });
});
