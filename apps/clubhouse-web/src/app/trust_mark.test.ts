import {TestBed} from '@angular/core/testing';
import {describe, expect, it} from 'vitest';
import {TrustMark} from './trust_mark.js';

describe('TrustMark', () => {
  it.each([
    [
      'verified',
      'The linked checkout sealed this record and every event agrees with its content; it does not show that the checkout left nothing out.',
    ],
    [
      'signed',
      'The linked checkout sealed this record and its events follow one another; the text held back was not checked, nor does it show that nothing else was left out.',
    ],
    [
      'not verified',
      'What is stored no longer agrees with itself, so it proves nothing.',
    ],
  ] as const)('says beside "%s" what it proves and does not', (mark, says) => {
    // Arrange
    const fixture = TestBed.createComponent(TrustMark);
    fixture.componentRef.setInput('mark', mark);

    // Act
    fixture.detectChanges();

    // Assert
    const shown = fixture.nativeElement as HTMLElement;
    const text = shown.textContent.replace(/\s+/g, ' ').trim();
    expect(text).toBe(`${mark} ${says}`);
  });
});
