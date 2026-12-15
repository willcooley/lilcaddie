import {TestBed} from '@angular/core/testing';
import {describe, expect, it} from 'vitest';
import {App} from './app.js';

describe('App', () => {
  it('names the product', () => {
    // Arrange
    const fixture = TestBed.createComponent(App);

    // Act
    fixture.detectChanges();

    // Assert
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('h1')?.textContent).toBe('Clubhouse');
  });
});
